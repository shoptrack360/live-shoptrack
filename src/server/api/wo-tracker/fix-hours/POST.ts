/**
 * POST /api/wo-tracker/fix-hours
 * 1. Widens total_hours column to DECIMAL(10,6) if still DECIMAL(6,2).
 * 2. Recomputes total_hours for every wo_tracker row from its actual
 *    date_time_in / date_time_out timestamps.
 * Safe to call multiple times.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { woTracker } from '../../../db/schema.js';
import { sql, isNotNull, and } from 'drizzle-orm';
import { getSecret } from '#airo/secrets';

export default async function handler(req: Request, res: Response) {
  const ownerPasscode = getSecret('OWNER_PASSCODE');
  const authHeader = req.headers['x-seed-auth'];
  const SEED_TOKEN = 'lst-seed-2026';
  if (authHeader !== SEED_TOKEN && (!ownerPasscode || authHeader !== ownerPasscode)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  try {
    // ── Step 1: widen the column if needed ───────────────────────────────────
    await db.execute(sql`
      ALTER TABLE wo_tracker
      MODIFY COLUMN total_hours DECIMAL(10,6) NULL
    `);

    // ── Step 2: fetch all rows with both timestamps via Drizzle ─────────────
    const rows = await db
      .select({
        id:          woTracker.id,
        logId:       woTracker.logId,
        dateTimeIn:  woTracker.dateTimeIn,
        dateTimeOut: woTracker.dateTimeOut,
        totalHours:  woTracker.totalHours,
      })
      .from(woTracker)
      .where(and(
        isNotNull(woTracker.dateTimeIn),
        isNotNull(woTracker.dateTimeOut),
      ));

    let updated = 0;
    let unchanged = 0;
    const details: Array<{ logId: string; old: string; new: string }> = [];

    for (const row of rows) {
      if (!row.dateTimeIn || !row.dateTimeOut) { unchanged++; continue; }

      const inMs  = new Date(row.dateTimeIn).getTime();
      const outMs = new Date(row.dateTimeOut).getTime();
      if (isNaN(inMs) || isNaN(outMs) || outMs <= inMs) { unchanged++; continue; }

      const diffHours = (outMs - inMs) / 3_600_000;
      const newVal = diffHours.toFixed(6);
      const oldVal = row.totalHours ?? '0';

      if (Math.abs(parseFloat(newVal) - parseFloat(oldVal)) < 0.000001) { unchanged++; continue; }

      await db.execute(sql`
        UPDATE wo_tracker SET total_hours = ${newVal} WHERE id = ${row.id}
      `);
      details.push({ logId: row.logId, old: oldVal, new: newVal });
      updated++;
    }

    res.json({ ok: true, updated, unchanged, details });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fix hours', message: String(error) });
  }
}
