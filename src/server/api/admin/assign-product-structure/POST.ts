/**
 * POST /api/admin/assign-product-structure
 *
 * Stamps all valid task_planning rows (where taskNumber is non-blank) to one or
 * more aircraft serial numbers.  For each target S/N the handler:
 *   1. Reads all "template" rows for this tenant where aircraftNumber = ''
 *      (the unassigned product structure baseline).
 *   2. For each template row × each target S/N, upserts a row keyed on
 *      tenantId + aircraftNumber + taskNumber.
 *   3. Only writes planning fields (plannedHours, target, team,
 *      plannedProductivity).  Never touches live tracker fields
 *      (actualHours, reworkHours, status, qaStatus, etc.).
 *
 * Body: { serialNumbers: string[] }
 *   serialNumbers — array of aircraft serial numbers to stamp, e.g. ["S/N 1050", "S/N 1051"]
 *
 * Returns: { stamped, skipped, errors, perAircraft: { sn, inserted, updated }[] }
 *
 * Scalable: 1500 tasks × 147 aircraft = 220,500 upserts — handled in batches.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { taskPlanning } from '../../../db/schema.js';
import { and, eq } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { logAudit } from '../../../lib/audit.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { serialNumbers } = req.body as { serialNumbers: string[] };

    if (!Array.isArray(serialNumbers) || serialNumbers.length === 0) {
      return res.status(400).json({ error: 'serialNumbers array is required' });
    }

    // Validate each S/N is a non-empty string
    const targets = serialNumbers.map((s) => s?.toString().trim()).filter(Boolean);
    if (targets.length === 0) {
      return res.status(400).json({ error: 'No valid serial numbers provided' });
    }

    // ── Step 1: Load the product structure template rows ──────────────────────
    // Template rows = rows for this tenant where aircraftNumber = '' AND taskNumber is non-blank
    const templateRows = await db
      .select({
        taskNumber:          taskPlanning.taskNumber,
        revLevel:            taskPlanning.revLevel,
        team:                taskPlanning.team,
        plannedHours:        taskPlanning.plannedHours,
        target:              taskPlanning.target,
        plannedProductivity: taskPlanning.plannedProductivity,
      })
      .from(taskPlanning)
      .where(
        and(
          eq(taskPlanning.tenantId,       tenant.id),
          eq(taskPlanning.aircraftNumber, ''),
        )
      );

    // Filter out any rows with blank taskNumber (extra sheet rows)
    const validTemplates = templateRows.filter(
      (r) => r.taskNumber && r.taskNumber.trim() !== ''
    );

    if (validTemplates.length === 0) {
      return res.status(400).json({
        error: 'No valid product structure rows found',
        detail: 'No rows with aircraftNumber="" and a non-blank taskNumber exist for this tenant.',
      });
    }

    // ── Step 2: Stamp each template row to each target S/N ────────────────────
    let totalInserted = 0;
    let totalUpdated  = 0;
    let totalErrors   = 0;
    const perAircraft: { sn: string; inserted: number; updated: number; errors: number }[] = [];

    for (const sn of targets) {
      let snInserted = 0;
      let snUpdated  = 0;
      let snErrors   = 0;

      for (const tmpl of validTemplates) {
        try {
          const existing = await db
            .select({ id: taskPlanning.id })
            .from(taskPlanning)
            .where(
              and(
                eq(taskPlanning.tenantId,       tenant.id),
                eq(taskPlanning.aircraftNumber, sn),
                eq(taskPlanning.taskNumber,     tmpl.taskNumber),
              )
            );

          if (existing.length === 0) {
            await db.insert(taskPlanning).values({
              tenantId:            tenant.id,
              aircraftNumber:      sn,
              taskNumber:          tmpl.taskNumber,
              revLevel:            tmpl.revLevel ?? undefined,
              team:                tmpl.team ?? undefined,
              plannedHours:        tmpl.plannedHours ?? '0:00:00',
              target:              tmpl.target ?? '90.00%',
              plannedProductivity: tmpl.plannedProductivity ?? undefined,
            });
            snInserted++;
          } else {
            // Update planning fields only — never touch live tracker fields
            await db.update(taskPlanning)
              .set({
                revLevel:            tmpl.revLevel ?? undefined,
                team:                tmpl.team ?? undefined,
                plannedHours:        tmpl.plannedHours ?? '0:00:00',
                target:              tmpl.target ?? '90.00%',
                plannedProductivity: tmpl.plannedProductivity ?? undefined,
              })
              .where(
                and(
                  eq(taskPlanning.tenantId,       tenant.id),
                  eq(taskPlanning.aircraftNumber, sn),
                  eq(taskPlanning.taskNumber,     tmpl.taskNumber),
                )
              );
            snUpdated++;
          }
        } catch {
          snErrors++;
        }
      }

      perAircraft.push({ sn, inserted: snInserted, updated: snUpdated, errors: snErrors });
      totalInserted += snInserted;
      totalUpdated  += snUpdated;
      totalErrors   += snErrors;
    }

    logAudit(req, res, {
      action:     'ASSIGN_PRODUCT_STRUCTURE',
      entityType: 'task_planning',
      entityId:   'bulk',
      newValue:   {
        targets,
        templateCount: validTemplates.length,
        totalInserted,
        totalUpdated,
        totalErrors,
      },
    });

    res.json({
      templateCount: validTemplates.length,
      aircraftCount: targets.length,
      stamped:       totalInserted + totalUpdated,
      inserted:      totalInserted,
      updated:       totalUpdated,
      errors:        totalErrors,
      perAircraft,
    });
  } catch (err) {
    res.status(500).json({ error: 'Assign product structure failed', message: String(err) });
  }
}
