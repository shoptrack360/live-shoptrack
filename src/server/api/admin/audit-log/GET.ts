/**
 * GET /api/admin/audit-log
 *
 * Returns paginated, filterable audit log entries for the current tenant.
 * Admin role required (enforced via X-Admin-User header set by the frontend
 * after the admin-auth gate — same pattern as all other admin endpoints).
 *
 * Query params:
 *   page      number  (default 1)
 *   limit     number  (default 50, max 200)
 *   username  string  (filter by exact username)
 *   action    string  (filter by action prefix, e.g. "USER_")
 *   from      ISO date string  (created_at >=)
 *   to        ISO date string  (created_at <=)
 *
 * Response: { total: number, page: number, limit: number, rows: AuditRow[] }
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const tenantId = Number(tenant.id) || 1;

    // ── Parse query params ────────────────────────────────────────────────────
    const page     = Math.max(1, parseInt(String(req.query.page  ?? '1'),  10) || 1);
    const limit    = Math.min(200, Math.max(1, parseInt(String(req.query.limit ?? '50'), 10) || 50));
    const offset   = (page - 1) * limit;
    const username = String(req.query.username ?? '').trim().replace(/'/g, "''");
    const action   = String(req.query.action   ?? '').trim().replace(/'/g, "''");
    const from     = String(req.query.from     ?? '').trim();
    const to       = String(req.query.to       ?? '').trim();

    // ── Build WHERE clause ────────────────────────────────────────────────────
    const conditions: string[] = [`tenant_id = ${tenantId}`];
    if (username) conditions.push(`username = '${username}'`);
    if (action)   conditions.push(`action LIKE '${action}%'`);
    if (from)     conditions.push(`created_at >= '${from.slice(0, 32)}'`);
    if (to)       conditions.push(`created_at <= '${to.slice(0, 32)}'`);

    const where = conditions.join(' AND ');

    // ── Count ─────────────────────────────────────────────────────────────────
    const countResult = await db.execute(sql.raw(
      `SELECT COUNT(*) AS total FROM audit_log WHERE ${where}`
    )) as unknown;
    // Drizzle mysql2 returns [rows, fields] — rows is the first element
    const countRows = (Array.isArray(countResult) && Array.isArray(countResult[0]))
      ? countResult[0] as Array<Record<string, unknown>>
      : Array.isArray(countResult) ? countResult as Array<Record<string, unknown>>
      : (countResult as { rows?: Array<Record<string, unknown>> }).rows ?? [];
    const total = Number((countRows[0] as Record<string, unknown>)?.total ?? 0);

    // ── Fetch page ────────────────────────────────────────────────────────────
    const rawResult = await db.execute(sql.raw(
      `SELECT id, tenant_id, user_id, username, action, entity_type, entity_id,
              old_value, new_value, ip_address, user_agent, created_at
       FROM audit_log
       WHERE ${where}
       ORDER BY created_at DESC
       LIMIT ${limit} OFFSET ${offset}`
    )) as unknown;
    const data: unknown[] = (Array.isArray(rawResult) && Array.isArray(rawResult[0]))
      ? rawResult[0] as unknown[]
      : Array.isArray(rawResult) ? rawResult as unknown[]
      : (rawResult as { rows?: unknown[] }).rows ?? [];

    res.json({ total, page, limit, rows: data });
  } catch (err) {
    res.status(500).json({ error: 'AUDIT_LOG_ERROR', message: String(err) });
  }
}
