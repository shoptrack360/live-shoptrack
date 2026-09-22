/**
 * GET /api/admin/records-archive?month=YYYY-MM
 *
 * Returns all planning_history rows for the given calendar month as a
 * downloadable CSV file. Records are IMMUTABLE — this endpoint is read-only.
 *
 * Query params:
 *   month  — required, format "YYYY-MM" (e.g. "2026-09")
 *
 * CSV columns:
 *   Record ID, When, Changed By, Entity Type, Entity Ref, Action, Field, Old Value, New Value
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { planningHistory } from '../../../db/schema.js';
import { and, gte, lt, asc } from 'drizzle-orm';

function escapeCSV(val: string | null | undefined): string {
  if (val == null) return '';
  const s = String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export default async function handler(req: Request, res: Response) {
  try {
    const { month } = req.query as { month?: string };

    if (!month || !/^\d{4}-\d{2}$/.test(month)) {
      return res.status(400).json({ error: 'month query param required (format: YYYY-MM)' });
    }

    const [year, mon] = month.split('-').map(Number);
    const start = new Date(year, mon - 1, 1);          // first day of month (local)
    const end   = new Date(year, mon, 1);               // first day of next month

    const rows = await db
      .select()
      .from(planningHistory)
      .where(and(
        gte(planningHistory.changedAt, start),
        lt(planningHistory.changedAt, end),
      ))
      .orderBy(asc(planningHistory.changedAt));

    if (rows.length === 0) {
      return res.status(404).json({ error: `No records found for ${month}` });
    }

    const header = ['Record ID', 'When', 'Changed By', 'Entity Type', 'Entity Ref', 'Action', 'Field', 'Old Value', 'New Value'];
    const lines  = [header.join(',')];

    for (const r of rows) {
      lines.push([
        escapeCSV(String(r.id)),
        escapeCSV(r.changedAt ? new Date(r.changedAt).toISOString() : ''),
        escapeCSV(r.changedBy),
        escapeCSV(r.entityType),
        escapeCSV(r.entityRef),
        escapeCSV(r.action),
        escapeCSV(r.field),
        escapeCSV(r.oldValue),
        escapeCSV(r.newValue),
      ].join(','));
    }

    const csv      = lines.join('\r\n');
    const filename = `records-${month}.csv`;

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate archive', message: String(err) });
  }
}
