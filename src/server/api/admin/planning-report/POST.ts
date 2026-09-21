import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { aircraft, tasks } from '../../../db/schema.js';
import { asc } from 'drizzle-orm';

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

// Build the combined product planning CSV (Aircraft + Tasks)
export async function buildPlanningCSV(): Promise<{ csv: string; filename: string; aircraftCount: number; taskCount: number }> {
  const [aircraftData, tasksData] = await Promise.all([
    db.select().from(aircraft).orderBy(asc(aircraft.serialNumber)),
    db.select().from(tasks).orderBy(asc(tasks.taskNumber)),
  ]);

  const aircraftRows = aircraftData.map(r => ({
    'Section': 'Aircraft',
    'ID': r.id,
    'Serial Number': r.serialNumber,
    'Model': r.model ?? '',
    'Description': r.description ?? '',
    'Active': r.active ? 'Yes' : 'No',
    'Created': r.createdAt?.toISOString() ?? '',
  }));

  const taskRows = tasksData.map(r => ({
    'Section': 'Task',
    'ID': r.id,
    'Serial Number': r.taskNumber,
    'Model': r.revLevel,
    'Description': r.description ?? '',
    'Active': r.active ? 'Yes' : 'No',
    'Created': r.createdAt?.toISOString() ?? '',
  }));

  const allRows = [...aircraftRows, ...taskRows];
  const csv = toCSV(allRows);
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `ShopTrack-Product-Planning-${timestamp}.csv`;

  return { csv, filename, aircraftCount: aircraftRows.length, taskCount: taskRows.length };
}

// POST /api/admin/planning-report — manual trigger (returns CSV download)
export default async function handler(req: Request, res: Response) {
  try {
    const { csv, filename, aircraftCount, taskCount } = await buildPlanningCSV();

    console.log(`[planning-report] Manual trigger | aircraft: ${aircraftCount} | tasks: ${taskCount}`);

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate planning report', message: String(err) });
  }
}
