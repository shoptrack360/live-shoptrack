/**
 * DELETE /api/admin/demo/clear
 * Deletes all demo-seeded rows. Owner/system only.
 */
import type { Request, Response } from 'express';
import { validatePortalToken } from '../../../lib/portal-sessions.js';
import { clearDemoData } from '../../../db/seed-demo.js';

export default async function handler(req: Request, res: Response): Promise<void> {
  const session = validatePortalToken(req.headers['x-portal-token'] as string | undefined);
  if (!session || !['owner', 'system'].includes(session.role)) {
    res.status(403).json({ error: 'Owner or system access required' });
    return;
  }

  try {
    const counts = await clearDemoData();
    const total = Object.values(counts)
      .reduce((a, b) => a + b, 0) - (counts['demo_sessions_cleared'] ?? 0);
    res.json({ ok: true, counts, total, message: `Demo data cleared: ${total} rows deleted.` });
  } catch (err) {
    console.error('Demo clear error:', err);
    res.status(500).json({ error: 'Clear failed', detail: String(err) });
  }
}
