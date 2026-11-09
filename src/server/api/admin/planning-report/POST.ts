import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskPlanning, tasks } from '../../../db/schema.js';
import { asc, eq } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

// Converts an array of objects to a CSV string
function toCSV(rows: Record<string, unknown>[]): string {
  if (!rows.length) return '';
  const headers = Object.keys(rows[0]);
  const escape = (v: unknown) => {
    const s = v == null ? '' : String(v);
    return s.includes(',') || s.includes('"') || s.includes('\n')
      ? `"${s.replace(/"/g, '""')}"`
      : s;
  };
  return [
    headers.join(','),
    ...rows.map(r => headers.map(h => escape(r[h])).join(',')),
  ].join('\n');
}

export interface PlanningReportResult {
  csv: string;
  filename: string;
  aircraftCount: number;
  taskCount: number;
}

/**
 * Build the daily QA task approval report.
 * One row per task per S/N — sorted by S/N then task number.
 * Columns: S/N, Task Number, Task Description, Rev Level,
 *          Status, QA Status, Planned Hours, Actual Hours
 */
export async function buildPlanningCSV(tenantId: number): Promise<PlanningReportResult> {
  // Pull task_planning rows joined with tasks for description
  const rows = await db
    .select({
      aircraftNumber:  taskPlanning.aircraftNumber,
      taskNumber:      taskPlanning.taskNumber,
      description:     tasks.description,
      revLevel:        taskPlanning.revLevel,
      status:          taskPlanning.status,
      qaStatus:        taskPlanning.qaStatus,
      plannedHours:    taskPlanning.plannedHours,
      actualHours:     taskPlanning.actualHours,
    })
    .from(taskPlanning)
    .leftJoin(tasks, eq(taskPlanning.taskNumber, tasks.taskNumber))
    .where(eq(taskPlanning.tenantId, tenantId))
    .orderBy(asc(taskPlanning.aircraftNumber), asc(taskPlanning.taskNumber));

  // Filter out template rows (aircraftNumber = '')
  const filtered = rows.filter(r => r.aircraftNumber.trim() !== '');

  const csvRows = filtered.map(r => ({
    'S/N':              r.aircraftNumber,
    'Task Number':      r.taskNumber,
    'Description':      r.description ?? '',
    'Rev Level':        r.revLevel ?? '',
    'Status':           r.status,
    'QA Status':        r.qaStatus,
    'Planned Hours':    r.plannedHours,
    'Actual Hours':     r.actualHours,
  }));

  const csv = toCSV(csvRows);
  const dateLabel = new Date().toISOString().slice(0, 10);
  const filename = `ShopTrack-QA-Task-Approval-${dateLabel}.csv`;

  // Count distinct S/Ns and total task rows
  const snSet = new Set(filtered.map(r => r.aircraftNumber));

  return {
    csv,
    filename,
    aircraftCount: snSet.size,
    taskCount: filtered.length,
  };
}

// POST /api/admin/planning-report — manual trigger (returns CSV download)
export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { csv, filename, aircraftCount, taskCount } = await buildPlanningCSV(tenant.id);

    console.log(`[planning-report] Manual trigger | S/Ns: ${aircraftCount} | tasks: ${taskCount}`);

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate QA task approval report', message: String(err) });
  }
}
