import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { teamHours } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    if (!tenant) return res.status(401).json({ error: 'Unauthorized' });
    const id = parseInt(String(req.params.id), 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid ID' });
    const [row] = await db.select({ id: teamHours.id, team: teamHours.team, aircraftNumber: teamHours.aircraftNumber }).from(teamHours).where(and(eq(teamHours.id, id), eq(teamHours.tenantId, tenant.id))).limit(1);
    if (!row) return res.status(404).json({ error: 'Team hours row not found' });
    await db.delete(teamHours).where(and(eq(teamHours.id, id), eq(teamHours.tenantId, tenant.id)));
    res.json({ ok: true, deleted: `${row.team} / ${row.aircraftNumber}` });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete team hours row', message: String(err) });
  }
}
