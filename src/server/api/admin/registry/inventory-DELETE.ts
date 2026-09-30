import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { inventoryTracker } from '../../../db/schema.js';
import { eq } from 'drizzle-orm';

export default async function handler(req: Request, res: Response) {
  try {
    const id = parseInt(String(req.params.id), 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid ID' });
    const [row] = await db.select({ id: inventoryTracker.id, itemName: inventoryTracker.itemName }).from(inventoryTracker).where(eq(inventoryTracker.id, id)).limit(1);
    if (!row) return res.status(404).json({ error: 'Inventory item not found' });
    await db.delete(inventoryTracker).where(eq(inventoryTracker.id, id));
    res.json({ ok: true, deleted: row.itemName });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete inventory item', message: String(err) });
  }
}
