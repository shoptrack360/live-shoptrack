/**
 * POST /api/admin/import/team-hours
 *
 * Bulk upsert team planned hours baselines (Pulse-Dash source).
 * Client supplies planned hours per team × aircraft.
 * Actual hours are system-managed and never overwritten by this import.
 *
 * Body: { rows: Array<{ team, aircraftNumber, plannedHours }> }
 *
 * Behaviour per row:
 *   - If team × aircraft does NOT exist → INSERT with actualHours = '0:00:00'.
 *   - If team × aircraft ALREADY exists → UPDATE plannedHours only.
 *
 * Returns: { inserted, updated, skipped, errors, results }
 *
 * Max 2 000 rows per call.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { teamHours } from '../../../db/schema.js';
import { and, eq } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { logAudit } from '../../../lib/audit.js';

const MAX_ROWS = 2000;

interface TeamHoursImportRow {
  team:           string;
  aircraftNumber: string;
  plannedHours:   string; // HH:MM:SS or bare number
}

interface RowResult {
  key:    string; // "team|aircraftNumber"
  status: 'inserted' | 'updated' | 'skipped' | 'error';
  message?: string;
}

function normaliseHours(raw: string): string {
  const s = raw.trim();
  if (!s) return '0:00:00';
  if (/^\d+:\d{2}:\d{2}$/.test(s)) return s;
  if (/^\d+(\.\d+)?$/.test(s)) {
    const h = Math.floor(parseFloat(s));
    return `${h}:00:00`;
  }
  return s;
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { rows } = req.body as { rows: TeamHoursImportRow[] };

    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ error: 'rows array required' });
    }
    if (rows.length > MAX_ROWS) {
      return res.status(400).json({ error: `Max ${MAX_ROWS} rows per import call` });
    }

    const results: RowResult[] = [];
    let inserted = 0, updated = 0, skipped = 0, errors = 0;

    for (const raw of rows) {
      const team           = raw.team?.toString().trim();
      const aircraftNumber = raw.aircraftNumber?.toString().trim();
      const plannedHours   = normaliseHours(raw.plannedHours?.toString() ?? '');
      const key            = `${team}|${aircraftNumber}`;

      if (!team) {
        results.push({ key, status: 'error', message: 'team is required' });
        errors++; continue;
      }
      if (!aircraftNumber) {
        results.push({ key, status: 'error', message: 'aircraftNumber is required' });
        errors++; continue;
      }

      try {
        const existing = await db
          .select({ id: teamHours.id })
          .from(teamHours)
          .where(and(
            eq(teamHours.tenantId, tenant.id),
            eq(teamHours.team, team),
            eq(teamHours.aircraftNumber, aircraftNumber),
          ));

        if (existing.length === 0) {
          await db.insert(teamHours).values({
            tenantId:       tenant.id,
            team,
            aircraftNumber,
            plannedHours,
            // actualHours defaults to '0:00:00' — never set by import
          });
          results.push({ key, status: 'inserted' });
          inserted++;
        } else {
          await db
            .update(teamHours)
            .set({ plannedHours })
            .where(and(
              eq(teamHours.tenantId, tenant.id),
              eq(teamHours.team, team),
              eq(teamHours.aircraftNumber, aircraftNumber),
            ));
          results.push({ key, status: 'updated' });
          updated++;
        }
      } catch (rowErr) {
        results.push({ key, status: 'error', message: String(rowErr) });
        errors++;
      }
    }

    logAudit(req, res, {
      action:     'BULK_IMPORT_TEAM_HOURS',
      entityType: 'team_hours',
      entityId:   'bulk',
      newValue:   { inserted, updated, skipped, errors, total: rows.length },
    });

    res.json({ inserted, updated, skipped, errors, results });
  } catch (err) {
    res.status(500).json({ error: 'Bulk team hours import failed', message: String(err) });
  }
}
