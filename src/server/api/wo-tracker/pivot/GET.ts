/**
 * GET /api/wo-tracker/pivot
 * Returns a per-WO, per-Step hours pivot from wo_tracker rows.
 * Columns: Work Order #, Step #, Hours (No Rework), Hours (Rework), Grand Total
 * Also returns WO-level subtotals and a grand total row.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { woTracker } from '../../../db/schema.js';
import { isNotNull, isNull, and, gte, eq, or } from 'drizzle-orm';
import { getPeriodRange } from '../../../lib/periodRange.js';
import type { SQL } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export interface WoTrackerPivotStep {
  workOrderNumber: string;
  stepNumber: string;
  hoursNo: number;   // non-rework
  hoursYes: number;  // rework
  grandTotal: number;
}

export interface WoTrackerPivotWo {
  workOrderNumber: string;
  steps: WoTrackerPivotStep[];
  subtotalNo: number;
  subtotalYes: number;
  subtotal: number;
}

export interface WoTrackerPivotResponse {
  wos: WoTrackerPivotWo[];
  grandTotalNo: number;
  grandTotalYes: number;
  grandTotal: number;
  recordCount: number;
}

/** Convert HH:MM:SS or decimal string to decimal hours */
function parseHours(v: string | null | undefined): number {
  if (!v) return 0;
  const trimmed = v.trim();
  // HH:MM:SS format
  const hms = trimmed.match(/^(\d+):(\d{2}):(\d{2})$/);
  if (hms) {
    return parseInt(hms[1], 10) + parseInt(hms[2], 10) / 60 + parseInt(hms[3], 10) / 3600;
  }
  // Decimal
  const n = parseFloat(trimmed);
  return isNaN(n) ? 0 : n;
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { period } = req.query as Record<string, string | undefined>;
    const range = getPeriodRange(period);

    const conditions: SQL[] = [
      isNotNull(woTracker.totalHours) as SQL,
      isNotNull(woTracker.workOrderNumber) as SQL,
      eq(woTracker.tenantId, tenant.id) as SQL,
      // Exclude paused rows (IN PROGRESS + dateTimeOut set) — partial hours would
      // be double-counted once the step resumes and completes as a new row.
      or(
        isNull(woTracker.dateTimeOut),
        eq(woTracker.status, 'COMPLETE'),
      ) as SQL,
    ];
    if (range) {
      conditions.push(gte(woTracker.dateTimeOut, range.from) as SQL);
    }

    const records = await db
      .select({
        workOrderNumber: woTracker.workOrderNumber,
        stepNumber:      woTracker.stepNumber,
        rework:          woTracker.rework,
        totalHours:      woTracker.totalHours,
      })
      .from(woTracker)
      .where(and(...conditions));

    // Build nested map: WO → Step → { hoursNo, hoursYes }
    const woMap = new Map<string, Map<string, { hoursNo: number; hoursYes: number }>>();

    for (const r of records) {
      const wo = r.workOrderNumber ?? 'N/A';
      const step = r.stepNumber ?? 'Unknown';
      const hours = parseHours(r.totalHours);

      if (!woMap.has(wo)) woMap.set(wo, new Map());
      const stepMap = woMap.get(wo)!;
      if (!stepMap.has(step)) stepMap.set(step, { hoursNo: 0, hoursYes: 0 });
      const entry = stepMap.get(step)!;
      if (r.rework) { entry.hoursYes += hours; } else { entry.hoursNo += hours; }
    }

    const round = (n: number) => Math.round(n * 10000) / 10000;

    // Sort WOs and steps naturally
    const sortedWos = Array.from(woMap.keys()).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

    const wos: WoTrackerPivotWo[] = sortedWos.map(wo => {
      const stepMap = woMap.get(wo)!;
      const sortedSteps = Array.from(stepMap.keys()).sort((a, b) => {
        const na = parseInt(a.replace(/\D/g, ''), 10) || 0;
        const nb = parseInt(b.replace(/\D/g, ''), 10) || 0;
        return na - nb;
      });

      const steps: WoTrackerPivotStep[] = sortedSteps.map(step => {
        const { hoursNo, hoursYes } = stepMap.get(step)!;
        return {
          workOrderNumber: wo,
          stepNumber: step,
          hoursNo:    round(hoursNo),
          hoursYes:   round(hoursYes),
          grandTotal: round(hoursNo + hoursYes),
        };
      });

      const subtotalNo  = round(steps.reduce((s, r) => s + r.hoursNo, 0));
      const subtotalYes = round(steps.reduce((s, r) => s + r.hoursYes, 0));
      return { workOrderNumber: wo, steps, subtotalNo, subtotalYes, subtotal: round(subtotalNo + subtotalYes) };
    });

    const grandTotalNo  = round(wos.reduce((s, w) => s + w.subtotalNo, 0));
    const grandTotalYes = round(wos.reduce((s, w) => s + w.subtotalYes, 0));

    const response: WoTrackerPivotResponse = {
      wos,
      grandTotalNo,
      grandTotalYes,
      grandTotal: round(grandTotalNo + grandTotalYes),
      recordCount: records.length,
    };

    res.json(response);
  } catch (error) {
    res.status(500).json({ error: 'Failed to compute WO tracker pivot', message: String(error) });
  }
}
