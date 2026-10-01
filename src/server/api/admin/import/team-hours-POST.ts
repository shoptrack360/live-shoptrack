/**
 * POST /api/admin/import/team-hours
 *
 * Bulk upsert team_hours planning baseline rows.
 * Only writes plannedHours. Never touches actualHours — that is owned by the tracker.
 *
 * Body: { rows: Array<{ team, aircraftNumber, plannedHours }> }
 * Returns: { inserted, updated, skipped, errors, results }
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { teamHours } from '../../../db/schema.js';
import { and, eq, sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { logAudit } from '../../../lib/audit.js';

const MAX_ROWS = 2000;

interface TeamHoursRow {
  team:           string;
  aircraftNumber: string;
  plannedHours?:  string;
}

interface RowResult {
  key:      string;
  status:   'inserted' | 'updated' | 'skipped' | 'error';
  message?: string;
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { rows } = req.body as { rows: TeamHoursRow[] };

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
      const plannedHours   = raw.plannedHours?.toString().trim() || '0:00:00';
      const key = `${team}/${aircraftNumber}`;

      if (!team || !aircraftNumber) {
        results.push({ key: key || '(blank)', status: 'error', message: 'team and aircraftNumber are required' });
        errors++;
        continue;
      }

      try {
        // Upsert on unique key (tenant_id, team, aircraft_number) — atomic, no race condition.
        // Only plannedHours is written; actualHours is owned by the live tracker.
        const existing = await db
          .select({ id: teamHours.id })
          .from(teamHours)
          .where(and(
            eq(teamHours.tenantId, tenant.id),
            eq(teamHours.team, team),
            eq(teamHours.aircraftNumber, aircraftNumber),
          ));

        if (existing.length === 0) {
          await db.insert(teamHours).values({ tenantId: tenant.id, team, aircraftNumber, plannedHours })
            .onDuplicateKeyUpdate({ set: { plannedHours: sql`VALUES(planned_hours)` } });
          results.push({ key, status: 'inserted' });
          inserted++;
        } else {
          await db.update(teamHours)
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
    res.status(500).json({ error: 'Bulk team-hours import failed', message: String(err) });
  }
}
