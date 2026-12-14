import { randomInt } from 'crypto';
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { sql } from 'drizzle-orm';
import { checkActiveSessions, checkActiveSessionsByName } from '../../../lib/active-session-guard.js';
import { validatePortalTokenAsync } from '../../../lib/portal-sessions.js';
import { getTenant } from '../../../middleware/tenant.js';

export const INDIRECT_CATEGORIES = [
  'Cleaning',
  'Training',
  'Safety Meeting',
  'Tool Calibration',
  'Facility Maintenance',
  'Administrative',
  'Non-Aircraft Activity',
  'Other',
];

function generateLogId(): string {
  const now = new Date();
  const pad = (n: number, d = 2) => String(n).padStart(d, '0');
  const datePart = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  const timePart = `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  const rand = randomInt(1000, 10000);
  return `IND-${datePart}-${timePart}-${rand}`;
}

function extractRows(result: unknown): Record<string, unknown>[] {
  if (Array.isArray(result) && Array.isArray(result[0])) return result[0] as Record<string, unknown>[];
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  return (result as { rows?: Record<string, unknown>[] }).rows ?? [];
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const tenantId: number = tenant.id;
    const { name, stampNumber, category } = req.body as {
      name?: string;
      stampNumber?: string;
      category?: string;
    };

    // Resolve session role for admin bypass — async variant guarantees the
    // in-memory cache is fully loaded (or falls back to DB) before checking,
    // preventing the race condition where cache hasn't finished loading after
    // a server restart, which caused isAdminRole to resolve false and blocked
    // admin clock-ins with "name, stampNumber, and category are required."
    const rawToken = req.headers['x-portal-token'];
    const token = Array.isArray(rawToken) ? rawToken[0] : (rawToken ?? '');
    const session = token ? await validatePortalTokenAsync(token) : null;
    const sessionRole = session?.role ?? '';
    const isAdminRole = ['admin', 'system', 'owner'].includes(sessionRole.toLowerCase());

    if (!name || (!stampNumber && !isAdminRole) || !category) {
      return res.status(400).json({ error: 'name, stampNumber, and category are required.' });
    }
    if (!INDIRECT_CATEGORIES.includes(category)) {
      return res.status(400).json({ error: 'Invalid category.' });
    }

    // ── One active session rule ───────────────────────────────────────────────
    if (isAdminRole) {
      const conflict = await checkActiveSessionsByName(tenantId, name.trim());
      if (conflict) {
        return res.status(409).json({
          error: `You are currently clocked in to ${conflict.label}. Please clock out before starting a new session.`,
          code: 'ALREADY_CLOCKED_IN',
          conflict,
        });
      }
    } else {
      const conflict = await checkActiveSessions(tenantId, (stampNumber ?? '').trim());
      if (conflict) {
        return res.status(409).json({
          error: `You are currently clocked in to ${conflict.label}. Please clock out before starting a new session.`,
          code: 'ALREADY_CLOCKED_IN',
          conflict,
        });
      }
    }

    const logId = generateLogId();
    const now = new Date();
    const nowStr = now.toISOString().slice(0, 19).replace('T', ' ');

    const safeName = name.trim().toLowerCase().replace(/'/g, "''");
    const safeStamp = (stampNumber ?? '').trim().replace(/'/g, "''");
    const safeCat = category.replace(/'/g, "''");
    const safeLogId = logId.replace(/'/g, "''");

    await db.execute(sql.raw(
      `INSERT INTO indirect_hours (tenant_id, log_id, name, stamp_number, category, date_time_in, status)
       VALUES (${tenantId}, '${safeLogId}', '${safeName}', '${safeStamp}', '${safeCat}', '${nowStr}', 'IN PROGRESS')`
    ));

    const fetchResult = await db.execute(sql.raw(
      `SELECT id, log_id, name, stamp_number, category, date_time_in, date_time_out, total_hours, status
       FROM indirect_hours WHERE log_id = '${safeLogId}' LIMIT 1`
    )) as unknown;

    const rows = extractRows(fetchResult);
    const r = rows[0];
    if (!r) return res.status(500).json({ error: 'Insert succeeded but row not found.' });

    return res.status(201).json({
      id: r['id'],
      logId: r['log_id'],
      name: r['name'],
      stampNumber: r['stamp_number'],
      category: r['category'],
      dateTimeIn: r['date_time_in'],
      dateTimeOut: r['date_time_out'] ?? null,
      totalHours: r['total_hours'] ?? null,
      status: r['status'],
    });
  } catch (err) {
    console.error('[indirect-hours/clock-in]', err);
    return res.status(500).json({ error: 'Clock-in failed', message: String(err) });
  }
}
