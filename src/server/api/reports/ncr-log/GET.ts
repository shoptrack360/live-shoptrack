import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { ncrLog, aircraft } from '../../../db/schema.js';
import { desc, and, gte, eq, sql, SQL } from 'drizzle-orm';
import { getPeriodRange } from '../../../lib/periodRange.js';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    // wo filter is not applicable — ncrLog has no workOrder column
    // task filter is not applicable — ncrLog has no taskNumber column
    const { sn, line, period } = req.query as Record<string, string | undefined>;
    const snList:  string[] = sn   ? sn.split(',').map((v) => v.trim()).filter(Boolean) : [];
    const lineVal  = line?.trim() ?? '';

    const range = getPeriodRange(period);

    // ── Resolve S/Ns for line (Model) filter ────────────────────────────────────
    let effectiveSnList = snList;
    if (lineVal) {
      const lineAircraft = await db
        .select({ sn: aircraft.serialNumber })
        .from(aircraft)
        .where(and(
          eq(aircraft.tenantId, tenant.id),
          sql`TRIM(${aircraft.model}) = TRIM(${lineVal})` as unknown as SQL,
        ));
      const lineSns = lineAircraft.map((r) => r.sn);
      effectiveSnList = snList.length
        ? snList.filter((s) => lineSns.includes(s))
        : lineSns;
      if (effectiveSnList.length === 0) { res.json([]); return; }
    }

    const conditions: SQL[] = [eq(ncrLog.tenantId, tenant.id) as SQL];
    if (effectiveSnList.length) {
      const snPh = sql.join(effectiveSnList.map((s) => sql`${s}`), sql`, `);
      conditions.push(sql`TRIM(REPLACE(REPLACE(aircraft_number, 'S/N ', ''), 'S/N', '')) IN (${snPh})` as unknown as SQL);
    }
    if (range)                  conditions.push(gte(ncrLog.createdAt, range.from) as SQL);

    const rows = await db
      .select()
      .from(ncrLog)
      .where(and(...conditions))
      .orderBy(desc(ncrLog.createdAt))
      .limit(500);

    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch NCR log', message: String(error) });
  }
}
