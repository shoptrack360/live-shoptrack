/**
 * POST /api/admin/kpi/workforce-events
 * Logs a new workforce event for the tenant.
 * Requires admin token (X-Admin-Token header).
 */
import type { Request, Response } from 'express';
import { db } from '../../../../db/index.js';
import { workforceEvents } from '../../../../db/schema.js';
import { getTenant } from '../../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { eventType, employeeName, badgeNumber, department, eventDate, notes } = req.body as {
      eventType: string;
      employeeName: string;
      badgeNumber?: string;
      department?: string;
      eventDate: string;
      notes?: string;
    };

    if (!eventType || !employeeName || !eventDate) {
      return res.status(400).json({ error: 'eventType, employeeName, and eventDate are required.' });
    }

    const validTypes = ['new_hire', 'voluntary', 'involuntary', 'retirement', 'role_change'];
    if (!validTypes.includes(eventType)) {
      return res.status(400).json({ error: `Invalid eventType. Must be one of: ${validTypes.join(', ')}` });
    }

    const [result] = await db.insert(workforceEvents).values({
      tenantId:     tenant.id,
      eventType,
      employeeName: employeeName.trim(),
      badgeNumber:  badgeNumber?.trim() || null,
      department:   department?.trim() || null,
      eventDate:    eventDate.trim(),
      notes:        notes?.trim() || null,
    });

    res.status(201).json({ ok: true, id: (result as { insertId: number }).insertId });
  } catch (err) {
    res.status(500).json({ error: 'Failed to log workforce event', message: String(err) });
  }
}
