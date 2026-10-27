/**
 * POST /api/admin/import/workforce-baseline
 *
 * Bulk load historical workforce events into workforce_events.
 * Used for initial data load only — ongoing events are entered one at a time
 * via the Admin KPI Data tab.
 *
 * Body: { rows: Array<{ eventType, employeeName, badgeNumber?, department?, eventDate, notes? }> }
 * Returns: { inserted, skipped, errors, results }
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { workforceEvents } from '../../../db/schema.js';
import { getTenant } from '../../../middleware/tenant.js';

const MAX_ROWS = 2000;

const VALID_TYPES = new Set([
  'new_hire', 'voluntary', 'involuntary', 'retirement', 'role_change',
]);

interface WfRow {
  eventType:    string;
  employeeName: string;
  badgeNumber?: string;
  department?:  string;
  eventDate:    string;
  notes?:       string;
}

interface RowResult {
  key:      string;
  status:   'inserted' | 'skipped' | 'error';
  message?: string;
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { rows } = req.body as { rows: WfRow[] };

    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ error: 'rows array required' });
    }
    if (rows.length > MAX_ROWS) {
      return res.status(400).json({ error: `Max ${MAX_ROWS} rows per import call` });
    }

    const results: RowResult[] = [];
    let inserted = 0, skipped = 0, errors = 0;

    for (const raw of rows) {
      const eventType   = raw.eventType?.toString().trim().toLowerCase();
      const employeeName = raw.employeeName?.toString().trim();
      const eventDate   = raw.eventDate?.toString().trim();
      const key = `${employeeName}/${eventDate}/${eventType}`;

      if (!eventType || !VALID_TYPES.has(eventType)) {
        results.push({ key, status: 'error', message: `Invalid eventType: "${eventType}". Must be one of: ${[...VALID_TYPES].join(', ')}` });
        errors++;
        continue;
      }
      if (!employeeName) {
        results.push({ key, status: 'error', message: 'employeeName is required' });
        errors++;
        continue;
      }
      if (!eventDate) {
        results.push({ key, status: 'error', message: 'eventDate is required' });
        errors++;
        continue;
      }

      try {
        await db.insert(workforceEvents).values({
          tenantId:     tenant.id,
          eventType,
          employeeName,
          badgeNumber:  raw.badgeNumber?.toString().trim() || null,
          department:   raw.department?.toString().trim() || null,
          eventDate,
          notes:        raw.notes?.toString().trim() || null,
        });
        results.push({ key, status: 'inserted' });
        inserted++;
      } catch (e) {
        results.push({ key, status: 'error', message: String(e) });
        errors++;
      }
    }

    res.json({ inserted, skipped, errors, results });
  } catch (err) {
    res.status(500).json({ error: 'Import failed', message: String(err) });
  }
}
