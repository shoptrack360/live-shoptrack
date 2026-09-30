/**
 * POST /api/demo/cleanup
 *
 * Deletes all visitor-created rows from the demo tenant (tenant_id = 2)
 * that are tagged with the given session token.
 *
 * Called by:
 *   - The 30-minute hard timer in the frontend
 *   - The lock/exit button in the header
 *
 * Body: { token: string }
 *
 * Returns 200 { cleaned: true } always — cleanup is best-effort and should
 * never block the user from being redirected to /explore.
 */

import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { sql } from 'drizzle-orm';
import { demoTokenStore } from '../../../lib/demo-token-store.js';

// Tables that can hold visitor-created rows (all have session_token column)
const VISITOR_TABLES = [
  'task_timesheets',
  'wo_timesheets',
  'qa_task_approvals',
  'ncr_log',
  'rec_ncr_log',
  'receiving_inspection',
  'inventory_tracker',
  'tooling_certifications',
  'employee_training',
  'task_planning',
  'team_hours',
  'aircraft_summary',
  'work_orders',
  'wo_tracker',
  'qa_inspections',
  'ncr_workflow',
  'rec_ncr_forms',
  'wo_templates',
] as const;

export default async function handler(req: Request, res: Response): Promise<void> {
  const { token } = req.body as { token?: string };

  if (!token || typeof token !== 'string') {
    res.json({ cleaned: true }); // no-op — nothing to clean
    return;
  }

  try {
    for (const table of VISITOR_TABLES) {
      await db.execute(sql.raw(
        `DELETE FROM \`${table}\` WHERE tenant_id = 2 AND session_token = '${token.replace(/'/g, "''")}'`
      ));
    }

    // Remove the token from the in-memory store
    demoTokenStore.delete(token);

    console.log(`[demo-cleanup] Session ${token.slice(0, 8)}… wiped from demo tenant.`);
  } catch (err) {
    // Non-fatal — log but still return success so the redirect happens
    console.error('[demo-cleanup] Cleanup error (non-fatal):', err);
  }

  res.json({ cleaned: true });
}
