/**
 * POST /api/admin/kpi/safety-events
 * Logs a new safety event for the tenant.
 * Requires admin token (X-Admin-Token header).
 */
import type { Request, Response } from 'express';
import { db } from '../../../../db/index.js';
import { safetyEvents } from '../../../../db/schema.js';
import { getTenant } from '../../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { eventType, employeeName, badgeNumber, eventDate, description, daysLost, resolved } = req.body as {
      eventType: string;
      employeeName: string;
      badgeNumber?: string;
      eventDate: string;
      description?: string;
      daysLost?: number | null;
      resolved?: boolean;
    };

    if (!eventType || !employeeName || !eventDate) {
      return res.status(400).json({ error: 'eventType, employeeName, and eventDate are required.' });
    }

    const validTypes = ['recordable', 'lost_time', 'first_aid', 'near_miss', 'training_complete', 'property_damage'];
    if (!validTypes.includes(eventType)) {
      return res.status(400).json({ error: `Invalid eventType. Must be one of: ${validTypes.join(', ')}` });
    }

    const [result] = await db.insert(safetyEvents).values({
      tenantId:     tenant.id,
      eventType,
      employeeName: employeeName.trim(),
      badgeNumber:  badgeNumber?.trim() || null,
      eventDate:    eventDate.trim(),
      description:  description?.trim() || null,
      daysLost:     daysLost != null ? Number(daysLost) : null,
      resolved:     resolved ? 1 : 0,
    });

    res.status(201).json({ ok: true, id: (result as { insertId: number }).insertId });
  } catch (err) {
    res.status(500).json({ error: 'Failed to log safety event', message: String(err) });
  }
}
