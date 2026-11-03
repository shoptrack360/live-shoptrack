/**
 * GET /api/admin/demo/status
 * Returns whether demo data is currently active. Admin/owner/system only.
 */
import type { Request, Response } from 'express';
import { validatePortalToken } from '../../../../lib/portal-sessions.js';
import { getDemoStatus } from '../../../../db/seed-demo.js';

export default async function handler(req: Request, res: Response): Promise<void> {
  const session = validatePortalToken(req.headers['x-portal-token'] as string | undefined);
  if (!session || !['owner', 'system', 'admin'].includes(session.role)) {
    res.status(403).json({ error: 'Admin access required' });
    return;
  }

  try {
    const status = await getDemoStatus();
    res.json(status);
  } catch (err) {
    res.status(500).json({ error: 'Status check failed', detail: String(err) });
  }
}
