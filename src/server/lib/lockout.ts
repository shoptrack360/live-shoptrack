/**
 * lockout.ts — Account-level brute-force lockout helpers
 *
 * Policy:
 *  - 5 consecutive failed login attempts → account locked for 15 minutes
 *  - Successful login resets failed_attempts to 0 and clears locked_until
 *  - All checks are tenant-scoped (username is unique per tenant)
 *
 * Usage in auth handlers:
 *
 *   const lock = await checkLockout(tenantId, username);
 *   if (lock.locked) {
 *     return res.status(423).json({ error: 'ACCOUNT_LOCKED', minutesLeft: lock.minutesLeft });
 *   }
 *
 *   const valid = await bcrypt.compare(passcode, hash);
 *   if (!valid) {
 *     await recordFailedAttempt(tenantId, username);
 *     return res.status(401).json({ error: 'INVALID_CREDENTIALS' });
 *   }
 *
 *   await clearLockout(tenantId, username);
 */

import { db } from '../db/client.js';
import { sql } from 'drizzle-orm';

const MAX_ATTEMPTS   = 5;
const LOCKOUT_MINUTES = 15;

interface LockoutStatus {
  locked: boolean;
  minutesLeft: number;
}

/**
 * Check whether the account is currently locked.
 * Returns { locked: false } if the account is clear or the lockout has expired.
 */
export async function checkLockout(tenantId: number, username: string): Promise<LockoutStatus> {
  try {
    const rows = await db.execute(sql.raw(
      `SELECT failed_attempts, locked_until
       FROM users
       WHERE tenant_id = ${tenantId}
         AND username  = '${username.replace(/'/g, "''")}'
       LIMIT 1`
    )) as unknown as Array<{ failed_attempts: number; locked_until: string | null }>;

    const row = Array.isArray(rows)
      ? rows[0]
      : (rows as { rows?: unknown[] }).rows?.[0] as { failed_attempts: number; locked_until: string | null } | undefined;

    if (!row) return { locked: false, minutesLeft: 0 };

    if (row.locked_until) {
      const lockedUntil = new Date(row.locked_until);
      const now = new Date();
      if (lockedUntil > now) {
        const minutesLeft = Math.ceil((lockedUntil.getTime() - now.getTime()) / 60_000);
        return { locked: true, minutesLeft };
      }
      // Lockout expired — auto-clear
      await clearLockout(tenantId, username);
    }

    return { locked: false, minutesLeft: 0 };
  } catch (err) {
    console.error('[lockout] checkLockout error:', String(err));
    return { locked: false, minutesLeft: 0 }; // fail open — don't block login on DB error
  }
}

/**
 * Increment failed_attempts. If MAX_ATTEMPTS is reached, set locked_until.
 */
export async function recordFailedAttempt(tenantId: number, username: string): Promise<void> {
  try {
    const lockedUntilExpr = `DATE_ADD(NOW(), INTERVAL ${LOCKOUT_MINUTES} MINUTE)`;

    await db.execute(sql.raw(
      `UPDATE users
       SET failed_attempts = failed_attempts + 1,
           locked_until    = CASE
             WHEN failed_attempts + 1 >= ${MAX_ATTEMPTS} THEN ${lockedUntilExpr}
             ELSE locked_until
           END
       WHERE tenant_id = ${tenantId}
         AND username  = '${username.replace(/'/g, "''")}'`
    ));
  } catch (err) {
    console.error('[lockout] recordFailedAttempt error:', String(err));
  }
}

/**
 * Reset failed_attempts and clear locked_until on successful login.
 */
export async function clearLockout(tenantId: number, username: string): Promise<void> {
  try {
    await db.execute(sql.raw(
      `UPDATE users
       SET failed_attempts = 0,
           locked_until    = NULL
       WHERE tenant_id = ${tenantId}
         AND username  = '${username.replace(/'/g, "''")}'`
    ));
  } catch (err) {
    console.error('[lockout] clearLockout error:', String(err));
  }
}
