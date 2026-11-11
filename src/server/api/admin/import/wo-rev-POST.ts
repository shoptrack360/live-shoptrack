/**
 * POST /api/admin/import/wo-rev
 *
 * Bulk upsert WO & Rev planning rows into team_hours.
 * Composite key: (tenant_id, wo_number)
 * - woNumber is required (format: MFG-0001)
 * - revLevel is required (e.g. "Rev A")
 * - team, aircraftNumber, plannedHours, target, plannedProductivity are optional
 *
 * Body: { rows: Array<{ woNumber, revLevel, plannedHours?, target?, team?, aircraftNumber?, plannedProductivity? }> }
 * Returns: { inserted, updated, skipped, errors, results }
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { teamHours, workOrders } from '../../../db/schema.js';
import { and, eq, sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { logAudit } from '../../../lib/audit.js';

const MAX_ROWS = 2000;

// MFG-XXXX format — at least 4 digits after the dash
const WO_PATTERN = /^MFG-\d{4,}$/i;

interface WoRevRow {
  woNumber:             string;
  revLevel:             string;
  plannedHours?:        string;
  target?:              string;
  team?:                string;
  aircraftNumber?:      string;
  plannedProductivity?: string;
  productLine?:         string; // e.g. "TF-200" — optional
}

interface RowResult {
  key:      string;
  status:   'inserted' | 'updated' | 'skipped' | 'error';
  message?: string;
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { rows } = req.body as { rows: WoRevRow[] };

    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ error: 'rows array required' });
    }
    if (rows.length > MAX_ROWS) {
      return res.status(400).json({ error: `Max ${MAX_ROWS} rows per import call` });
    }

    const results: RowResult[] = [];
    let inserted = 0, updated = 0, skipped = 0, errors = 0;

    for (const raw of rows) {
      const woNumber            = raw.woNumber?.toString().trim().toUpperCase();
      const revLevel            = raw.revLevel?.toString().trim() || null;
      const plannedHours        = raw.plannedHours?.toString().trim() || '0:00:00';
      const target              = raw.target?.toString().trim() || '90.00%';
      const team                = raw.team?.toString().trim() || null;
      const aircraftNumber      = raw.aircraftNumber?.toString().trim() || null;
      const plannedProductivity = raw.plannedProductivity?.toString().trim() || null;
      const productLine         = raw.productLine?.toString().trim().toUpperCase() || null;
      const key                 = woNumber || '(blank)';

      if (!woNumber) {
        results.push({ key, status: 'error', message: 'woNumber is required' });
        errors++;
        continue;
      }
      if (!WO_PATTERN.test(woNumber)) {
        results.push({ key, status: 'error', message: `Invalid WO format — expected MFG-XXXX, got "${woNumber}"` });
        errors++;
        continue;
      }
      if (!revLevel) {
        results.push({ key, status: 'error', message: 'revLevel is required (e.g. "Rev A")' });
        errors++;
        continue;
      }

      try {
        // ── 1. Upsert into work_orders registry so WO tab shows this WO ──────
        const existingWo = await db
          .select({ id: workOrders.id })
          .from(workOrders)
          .where(and(
            eq(workOrders.tenantId,    tenant.id),
            eq(workOrders.orderNumber, woNumber),
          ));
        if (existingWo.length === 0) {
          await db.insert(workOrders).values({
            tenantId:    tenant.id,
            orderNumber: woNumber,
            revLevel:    revLevel ?? null,
            productLine: productLine ?? null,
            active:      1 as unknown as boolean,
          }).onDuplicateKeyUpdate({
            set: {
              revLevel:    sql`VALUES(rev_level)`,
              productLine: sql`VALUES(product_line)`,
            },
          });
        } else {
          // Only update revLevel + productLine — don't overwrite customer/description set manually
          await db.update(workOrders)
            .set({ revLevel: revLevel ?? null, ...(productLine !== null && { productLine }) })
            .where(and(
              eq(workOrders.tenantId,    tenant.id),
              eq(workOrders.orderNumber, woNumber),
            ));
        }

        // ── 2. Upsert into team_hours (planning baseline) ────────────────────
        const existing = await db
          .select({ id: teamHours.id })
          .from(teamHours)
          .where(and(
            eq(teamHours.tenantId,  tenant.id),
            eq(teamHours.woNumber,  woNumber),
          ));

        if (existing.length === 0) {
          await db.insert(teamHours).values({
            tenantId:            tenant.id,
            woNumber,
            revLevel,
            team:                team ?? null,
            aircraftNumber:      aircraftNumber ?? null,
            plannedHours,
            target,
            plannedProductivity: plannedProductivity ?? null,
          }).onDuplicateKeyUpdate({
            set: {
              revLevel:            sql`VALUES(rev_level)`,
              team:                sql`VALUES(team)`,
              aircraftNumber:      sql`VALUES(aircraft_number)`,
              plannedHours:        sql`VALUES(planned_hours)`,
              target:              sql`VALUES(target)`,
              plannedProductivity: sql`VALUES(planned_productivity)`,
            },
          });
          results.push({ key, status: 'inserted' });
          inserted++;
        } else {
          await db.update(teamHours)
            .set({
              revLevel,
              team:                team ?? null,
              aircraftNumber:      aircraftNumber ?? null,
              plannedHours,
              target,
              plannedProductivity: plannedProductivity ?? null,
            })
            .where(and(
              eq(teamHours.tenantId,  tenant.id),
              eq(teamHours.woNumber,  woNumber),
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
      action:     'BULK_IMPORT_WO_REV',
      entityType: 'team_hours',
      entityId:   'bulk',
      newValue:   { inserted, updated, skipped, errors, total: rows.length },
    });

    res.json({ inserted, updated, skipped, errors, results });
  } catch (err) {
    res.status(500).json({ error: 'Bulk WO & Rev import failed', message: String(err) });
  }
}
