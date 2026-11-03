/**
 * POST /api/admin/demo/seed
 * Seeds demo data into tenant 1. Owner/system only.
 */
import type { Request, Response } from 'express';
import { validatePortalToken } from '../../../lib/portal-sessions.js';
import { seedDemoData, getDemoStatus } from '../../../db/seed-demo.js';

export default async function handler(req: Request, res: Response): Promise<void> {
  const session = validatePortalToken(req.headers['x-portal-token'] as string | undefined);
  if (!session || !['owner', 'system'].includes(session.role)) {
    res.status(403).json({ error: 'Owner or system access required' });
    return;
  }

  const status = await getDemoStatus();
  if (status.active) {
    res.status(409).json({ error: 'Demo data is already loaded. Clear it first before re-seeding.' });
    return;
  }

  try {
    const counts = await seedDemoData();
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    res.json({ ok: true, counts, total, message: `Demo data loaded: ${total} rows across ${Object.keys(counts).length} tables.` });
  } catch (err) {
    console.error('Demo seed error:', err);
    res.status(500).json({ error: 'Seed failed', detail: String(err) });
  }
}
