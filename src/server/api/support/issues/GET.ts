/**
 * GET /api/support/issues
 * Returns all support issues for the current tenant, newest first.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    // Use tagged template literal so Drizzle returns plain JS objects
    const rows = await db.execute(
      sql`SELECT id, tenant_id, reported_by, tenant_name, description, status, resolution,
                 created_at, updated_at
          FROM support_issues
          WHERE tenant_id = ${tenant.id}
          ORDER BY created_at DESC
          LIMIT 500`
    );

    // Drizzle mysql2 returns [rows, fields] — rows is the first element
    const data = Array.isArray(rows) && Array.isArray(rows[0]) ? rows[0] : rows;
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch support issues', message: String(err) });
  }
}
