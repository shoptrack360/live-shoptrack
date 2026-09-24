/**
 * audit.ts — Reusable server-side audit logging helper
 *
 * Usage in any handler:
 *
 *   import { logAudit } from '../../lib/audit.js';
 *
 *   await logAudit(req, res, {
 *     action:     'USER_CREATE',
 *     entityType: 'user',
 *     entityId:   String(newUser.id),
 *     newValue:   { username: newUser.username, role: newUser.role },
 *   });
 *
 * All writes are fire-and-forget (non-blocking) — a logging failure never
 * breaks the primary request. Errors are printed to stderr only.
 *
 * Action naming convention (SCREAMING_SNAKE_CASE):
 *   USER_CREATE  USER_UPDATE  USER_DELETE  USER_PASSCODE_CHANGE  USER_ROLE_CHANGE
 *   NCR_SIGN_STEP  WO_SIGN_STEP  QA_APPROVE  QA_REJECT
 *   TOOLING_CERT_CREATE  TOOLING_CERT_UPDATE
 *   EMPLOYEE_TRAINING_CREATE  EMPLOYEE_TRAINING_UPDATE
 *   COMPLIANCE_EMAIL_SENT  ADMIN_REPORT_SENT
 *   LOGIN_SUCCESS  LOGIN_FAIL  ACCOUNT_LOCKED
 */

import type { Request, Response } from 'express';
import { db } from '../db/client.js';
import { sql } from 'drizzle-orm';
import { getTenant } from '../middleware/tenant.js';

export interface AuditEntry {
  /** SCREAMING_SNAKE_CASE action name */
  action: string;
  /** Table / domain name, e.g. 'user', 'ncr', 'wo_template' */
  entityType?: string;
  /** Row identifier — string so it can hold any PK type */
  entityId?: string;
  /** Previous state — will be JSON-stringified if an object */
  oldValue?: unknown;
  /** New / resulting state — will be JSON-stringified if an object */
  newValue?: unknown;
  /** Override the resolved username (e.g. for login-fail events before session exists) */
  usernameOverride?: string;
  /** Override the resolved userId */
  userIdOverride?: number;
}

function serialize(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v === 'string') return v.slice(0, 4096);
  try {
    return JSON.stringify(v).slice(0, 4096);
  } catch {
    return String(v).slice(0, 4096);
  }
}

function getIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded) {
    const first = Array.isArray(forwarded) ? forwarded[0] : forwarded.split(',')[0];
    return first.trim().slice(0, 64);
  }
  return (req.socket?.remoteAddress ?? 'unknown').slice(0, 64);
}

/**
 * logAudit — fire-and-forget audit write.
 * Never throws; never awaited by callers for correctness.
 */
export function logAudit(req: Request, res: Response, entry: AuditEntry): void {
  // Resolve tenant — fall back to 1 if middleware hasn't run (e.g. health checks)
  let tenantId = 1;
  try { tenantId = Number(getTenant(res).id) || 1; } catch { /* ignore */ }

  // Resolve username from session header or override
  const username = (
    entry.usernameOverride ??
    (req.headers['x-portal-user'] as string | undefined) ??
    'system'
  ).slice(0, 128);

  const userId = entry.userIdOverride ?? null;
  const ip = getIp(req);
  const ua = (req.headers['user-agent'] ?? '').slice(0, 512);

  const oldVal = serialize(entry.oldValue);
  const newVal = serialize(entry.newValue);
  const entityType = entry.entityType ?? null;
  const entityId   = entry.entityId   ?? null;

  // Fire and forget — do not await
  db.execute(sql.raw(
    `INSERT INTO audit_log
       (tenant_id, user_id, username, action, entity_type, entity_id, old_value, new_value, ip_address, user_agent)
     VALUES
       (${tenantId},
        ${userId === null ? 'NULL' : userId},
        '${username.replace(/'/g, "''")}',
        '${entry.action.replace(/'/g, "''")}',
        ${entityType === null ? 'NULL' : `'${entityType.replace(/'/g, "''")}'`},
        ${entityId   === null ? 'NULL' : `'${entityId.replace(/'/g, "''")}'`},
        ${oldVal === null ? 'NULL' : `'${oldVal.replace(/'/g, "''")}'`},
        ${newVal === null ? 'NULL' : `'${newVal.replace(/'/g, "''")}'`},
        '${ip.replace(/'/g, "''")}',
        '${ua.replace(/'/g, "''")}')`
  )).catch((err: unknown) => {
    console.error('[audit] write failed:', String(err));
  });
}
