/**
 * POST /api/admin/migrate/wo-steps
 *
 * One-shot migration gate called by WoStepBuilder when the steps endpoint
 * returns a 500 (table not yet created). Runs the wo-steps migration and
 * returns 200 so the builder can retry the fetch.
 *
 * Safe to call multiple times — the migration is idempotent.
 */
import type { Request, Response } from 'express';
import { migrateWoSteps } from '../../../../db/migrate-wo-steps.js';

export default async function handler(_req: Request, res: Response) {
  try {
    await migrateWoSteps();
    res.json({ ok: true, message: 'WO steps migration complete' });
  } catch (err) {
    res.status(500).json({ error: 'Migration failed', message: String(err) });
  }
}
