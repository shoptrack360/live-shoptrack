import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { sql } from 'drizzle-orm';

function extractRows(result: unknown): Record<string, unknown>[] {
  if (Array.isArray(result) && Array.isArray(result[0])) return result[0] as Record<string, unknown>[];
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  return (result as { rows?: Record<string, unknown>[] }).rows ?? [];
}

export default async function handler(req: Request, res: Response) {
  try {
    const { id } = req.body as { id?: number };

    if (!id) {
      return res.status(400).json({ error: 'id is required.' });
    }

    const safeId = Number(id);
    if (!Number.isInteger(safeId) || safeId <= 0) {
      return res.status(400).json({ error: 'Invalid id.' });
    }

    // Fetch the row to get dateTimeIn
    const fetchResult = await db.execute(sql.raw(
      `SELECT id, date_time_in FROM indirect_hours WHERE id = ${safeId} LIMIT 1`
    )) as unknown;

    const rows = extractRows(fetchResult);
    const row = rows[0];
    if (!row) {
      return res.status(404).json({ error: 'Session not found.' });
    }

    const dateTimeIn = new Date(row['date_time_in'] as string);
    const now = new Date();
    const diffMs = now.getTime() - dateTimeIn.getTime();
    const totalHours = diffMs > 0 ? (diffMs / 3600000).toFixed(6) : '0.000000';
    const nowStr = now.toISOString().slice(0, 19).replace('T', ' ');

    await db.execute(sql.raw(
      `UPDATE indirect_hours SET date_time_out = '${nowStr}', total_hours = ${totalHours}, status = 'COMPLETE' WHERE id = ${safeId}`
    ));

    const updatedResult = await db.execute(sql.raw(
      `SELECT id, log_id, name, stamp_number, category, date_time_in, date_time_out, total_hours, status
       FROM indirect_hours WHERE id = ${safeId} LIMIT 1`
    )) as unknown;

    const updatedRows = extractRows(updatedResult);
    const r = updatedRows[0];

    return res.json({
      id: r['id'],
      logId: r['log_id'],
      name: r['name'],
      stampNumber: r['stamp_number'],
      category: r['category'],
      dateTimeIn: r['date_time_in'],
      dateTimeOut: r['date_time_out'],
      totalHours: r['total_hours'] ?? null,
      status: r['status'],
    });
  } catch (err) {
    console.error('[indirect-hours/clock-out]', err);
    return res.status(500).json({ error: 'Clock-out failed', message: String(err) });
  }
}
