import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskTimesheets, aircraft, tasks, users } from '../../../db/schema.js';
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
    // eslint-disable-next-line security/detect-object-injection
    ...rows.map(r => headers.map(h => escape(r[h])).join(',')),
  ].join('\n');
}

const TAB_LABELS: Record<string, string> = {
  records:  'Timesheet Records',
  aircraft: 'Aircraft',
  tasks:    'Tasks',
  users:    'Users',
  access:   'User Module Access',
};

export default async function handler(req: Request, res: Response) {
  try {
    const { tab, email } = req.body as { tab: string; email: string };
    if (!tab || !email?.trim()) {
      return res.status(400).json({ error: 'tab and email are required' });
    }

    // Fetch the relevant data
    let rows: Record<string, unknown>[] = [];
    if (tab === 'records') {
      const data = await db.select().from(taskTimesheets).orderBy(asc(taskTimesheets.id));
      rows = data.map(r => ({
        'Log ID': r.logId,
        'Name': r.name,
        'Stamp #': r.stampNumber,
        'Aircraft S/N': r.aircraftNumber,
        'Task #': r.taskNumber,
        'Rework': r.rework ? 'Yes' : 'No',
        'Date/Time In': r.dateTimeIn?.toISOString() ?? '',
        'Date/Time Out': r.dateTimeOut?.toISOString() ?? '',
        'Total Hours': r.totalHours ?? '',
        'Status': r.status,
      }));
    } else if (tab === 'aircraft') {
      const data = await db.select().from(aircraft).orderBy(asc(aircraft.serialNumber));
      rows = data.map(r => ({
        'ID': r.id,
        'Serial Number': r.serialNumber,
        'Model': r.model ?? '',
        'Description': r.description ?? '',
        'Active': r.active ? 'Yes' : 'No',
        'Created': r.createdAt?.toISOString() ?? '',
      }));
    } else if (tab === 'tasks') {
      const data = await db.select().from(tasks).orderBy(asc(tasks.taskNumber));
      rows = data.map(r => ({
        'ID': r.id,
        'Task #': r.taskNumber,
        'Rev Level': r.revLevel,
        'Description': r.description ?? '',
        'Active': r.active ? 'Yes' : 'No',
        'Created': r.createdAt?.toISOString() ?? '',
      }));
    } else if (tab === 'users') {
      const data = await db.select({
        id: users.id,
        username: users.username,
        stampNumber: users.stampNumber,
        role: users.role,
        active: users.active,
        createdAt: users.createdAt,
      }).from(users).orderBy(asc(users.username));
      rows = data.map(r => ({
        'ID': r.id,
        'Username': r.username,
        'Stamp #': r.stampNumber,
        'Role': r.role,
        'Active': r.active ? 'Yes' : 'No',
        'Created': r.createdAt?.toISOString() ?? '',
      }));
    }

    const csv = toCSV(rows);
    // eslint-disable-next-line security/detect-object-injection
    const tabLabel = TAB_LABELS[tab] ?? tab;
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `ShopTrack-${tabLabel.replace(/\s+/g, '-')}-${timestamp}.csv`;

    // In production, this would send via the email skill / SMTP.
    // For now, return the CSV as a downloadable response and log the intent.
    console.log(`[admin/report] Email report requested → ${email} | tab: ${tab} | rows: ${rows.length}`);

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate report', message: String(err) });
  }
}
