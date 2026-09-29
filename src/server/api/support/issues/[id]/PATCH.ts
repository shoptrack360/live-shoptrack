/**
 * PATCH /api/support/issues/:id
 * Updates status and/or resolution of a support issue.
 * Body: { status?, resolution? }
 */
import type { Request, Response } from 'express';
import { db } from '../../../../db/client.js';
import { sql } from 'drizzle-orm';
import { getTenant } from '../../../../middleware/tenant.js';

const VALID_STATUSES = ['open', 'in_progress', 'resolved'];

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const id = parseInt(String(req.params.id), 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid id' });

    const { status, resolution } = req.body as { status?: string; resolution?: string };

    if (status && !VALID_STATUSES.includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }

    if (!status && resolution === undefined) {
      return res.status(400).json({ error: 'Nothing to update' });
    }

    if (status && resolution !== undefined) {
      await db.execute(
        sql`UPDATE support_issues SET status = ${status}, resolution = ${resolution}
            WHERE id = ${id} AND tenant_id = ${tenant.id}`
      );
    } else if (status) {
      await db.execute(
        sql`UPDATE support_issues SET status = ${status}
            WHERE id = ${id} AND tenant_id = ${tenant.id}`
      );
    } else {
      await db.execute(
        sql`UPDATE support_issues SET resolution = ${resolution ?? ''}
            WHERE id = ${id} AND tenant_id = ${tenant.id}`
      );
    }

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update support issue', message: String(err) });
  }
}
