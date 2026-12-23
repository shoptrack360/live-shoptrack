import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { workOrders, aircraft, woTemplates, tenantProductLines } from '../../../db/schema.js';
import { asc, eq, and, or, isNull, notInArray } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

const SN_PREFIX = /^S\/N\s+/i;

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const woType = (req.query.type as string | undefined) ?? 'task';

    // Optional: ?line=TF-200 — filter aircraft to a specific product line.
    const lineFilter = typeof req.query.line === 'string' && req.query.line.trim()
      ? req.query.line.trim().toUpperCase()
      : null;

    if (woType === 'mro') {
      // MRO WOs and their N-numbers come from wo_templates where woType = 'mro'.
      // Rules mirror MFG:
      //   1. WO dropdown — exclude CLOSED templates (same as MFG closed exclusion).
      //   2. Aircraft dropdown — only N-numbers from OPEN MRO templates.
      //      If no OPEN MRO templates exist, return a blank list (no fallback).
      const mroRows = await db
        .select({ woNumber: woTemplates.woNumber, woStatus: woTemplates.woStatus, aircraftSN: woTemplates.aircraftSN })
        .from(woTemplates)
        .where(and(eq(woTemplates.tenantId, tenant.id), eq(woTemplates.woType, 'mro')))
        .orderBy(asc(woTemplates.woNumber));

      // N-numbers scoped to OPEN templates only — blank list when none are open.
      const openMroRows = mroRows.filter(r => r.woStatus === 'OPEN');
      const nNumbers = Array.from(
        new Set(
          openMroRows
            .map(r => r.aircraftSN?.trim())
            .filter((v): v is string => !!v)
        )
      ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

      return res.json({
        workOrders: mroRows
          .filter(r => r.woStatus !== 'CLOSED')
          .map(r => r.woNumber),
        aircraft: nNumbers,
        steps: [],
      });
    }

    // ── Task WO path ──────────────────────────────────────────────────────────

    const aircraftWhere = lineFilter
      ? and(
          eq(aircraft.tenantId, tenant.id),
          eq(aircraft.active, 1 as unknown as boolean),
          or(eq(aircraft.productLine, lineFilter), isNull(aircraft.productLine)),
        )
      : and(eq(aircraft.tenantId, tenant.id), eq(aircraft.active, 1 as unknown as boolean));

    // Fetch MRO WO numbers so we can exclude them from the task list.
    const mroWoNumbers = await db
      .select({ woNumber: woTemplates.woNumber })
      .from(woTemplates)
      .where(and(eq(woTemplates.tenantId, tenant.id), eq(woTemplates.woType, 'mro')));
    const mroSet = mroWoNumbers.map(r => r.woNumber);

    // Fetch CLOSED MFG WO template numbers.
    // IMPORTANT: use woNumber (e.g. "MFG-0006"), NOT workOrderNumber.
    // woNumber is the canonical identifier used by the WO tracker clock-in form.
    // workOrderNumber is a separate linked field that is often null for MFG templates.
    const closedWoTemplates = await db
      .select({ woNumber: woTemplates.woNumber })
      .from(woTemplates)
      .where(and(
        eq(woTemplates.tenantId, tenant.id),
        eq(woTemplates.woStatus, 'CLOSED'),
      ));
    const closedWoNumbers = closedWoTemplates.map(r => r.woNumber);

    // Combine MRO exclusions + CLOSED WO exclusions
    const excludedWoNumbers = [...new Set([...mroSet, ...closedWoNumbers])];

    const taskWoWhere = excludedWoNumbers.length > 0
      ? and(
          eq(workOrders.tenantId, tenant.id),
          eq(workOrders.active, 1 as unknown as boolean),
          notInArray(workOrders.orderNumber, excludedWoNumbers),
        )
      : and(eq(workOrders.tenantId, tenant.id), eq(workOrders.active, 1 as unknown as boolean));

    // Fetch S/Ns from active (non-closed) MFG WO templates so the aircraft
    // dropdown only shows aircraft that actually have open work orders.
    // Include OPEN and RELEASED MFG WOs — both are active/workable.
    // CLOSED is the only status that should hide a WO from the tracker dropdown.
    const activeWoTemplates = await db
      .select({ aircraftSN: woTemplates.aircraftSN })
      .from(woTemplates)
      .where(and(
        eq(woTemplates.tenantId, tenant.id),
        eq(woTemplates.woType, 'mfg'),
        or(eq(woTemplates.woStatus, 'OPEN'), eq(woTemplates.woStatus, 'RELEASED')),
      ));
    // Collect unique S/Ns from active MFG WO templates (strip "S/N " prefix if present)
    const activeWoSnSet = new Set(
      activeWoTemplates
        .map(r => r.aircraftSN?.replace(SN_PREFIX, '').trim())
        .filter((v): v is string => !!v)
    );

    const [woRows, aircraftRows, productLineRows] = await Promise.all([
      db.select({ orderNumber: workOrders.orderNumber })
        .from(workOrders)
        .where(taskWoWhere)
        .orderBy(asc(workOrders.orderNumber)),
      db.select({ serialNumber: aircraft.serialNumber, productLine: aircraft.productLine })
        .from(aircraft)
        .where(aircraftWhere)
        .orderBy(asc(aircraft.serialNumber)),
      db.select({ name: tenantProductLines.name, targetAircraftInFlow: tenantProductLines.targetAircraftInFlow })
        .from(tenantProductLines)
        .where(and(
          eq(tenantProductLines.tenantId, tenant.id),
          eq(tenantProductLines.active, 1 as unknown as boolean),
        )),
    ]);

    // Build productLine → target cap map
    const lineTargets = new Map<string, number>();
    for (const pl of productLineRows) {
      lineTargets.set(pl.name.toUpperCase(), pl.targetAircraftInFlow ?? 10);
    }

    // Normalize, dedup, numeric sort
    const seen = new Set<string>();
    const deduped = aircraftRows
      .map(r => ({
        sn: r.serialNumber.replace(SN_PREFIX, '').trim(),
        productLine: r.productLine?.toUpperCase() ?? null,
      }))
      .filter(r => {
        if (seen.has(r.sn)) return false;
        seen.add(r.sn);
        return true;
      })
      .sort((a, b) => a.sn.localeCompare(b.sn, undefined, { numeric: true }));

    // Cap per product line using targetAircraftInFlow
    const lineCounts = new Map<string, number>();
    const capped = deduped.filter(r => {
      if (!r.productLine) return true; // unassigned — always include
      const target = lineTargets.get(r.productLine) ?? 10;
      const count = lineCounts.get(r.productLine) ?? 0;
      if (count >= target) return false;
      lineCounts.set(r.productLine, count + 1);
      return true;
    });

    // Further filter to only S/Ns that appear on active (non-closed) MFG WO templates.
    // If no active WO templates exist yet (fresh tenant), fall back to the full capped list.
    const snFiltered = activeWoSnSet.size > 0
      ? capped.filter(r => activeWoSnSet.has(r.sn))
      : capped;

    // Dedup work order numbers (same WO may appear multiple times from historical inserts)
    const uniqueWOs = Array.from(new Set(woRows.map(r => r.orderNumber))).sort();
    res.json({
      workOrders: uniqueWOs,
      aircraft: snFiltered.map(r => `S/N ${r.sn}`),
      steps: [],
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch WO dropdown data', message: String(err) });
  }
}
