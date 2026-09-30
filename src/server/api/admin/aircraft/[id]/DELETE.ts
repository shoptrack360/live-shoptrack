import type { Request, Response } from 'express';
import { db }       from '../../../../db/client.js';
import { aircraft } from '../../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getTenant } from '../../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    if (!tenant) return res.status(401).json({ error: 'Unauthorized' });

    const id = parseInt(String(req.params.id), 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid aircraft ID' });

    // Verify the aircraft belongs to this tenant before deleting
    const [row] = await db
      .select({ id: aircraft.id, serialNumber: aircraft.serialNumber })
      .from(aircraft)
      .where(and(eq(aircraft.id, id), eq(aircraft.tenantId, tenant.id)))
      .limit(1);

    if (!row) return res.status(404).json({ error: 'Aircraft not found' });

    await db.delete(aircraft).where(and(eq(aircraft.id, id), eq(aircraft.tenantId, tenant.id)));

    res.json({ ok: true, deleted: row.serialNumber });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete aircraft', message: String(err) });
  }
}
