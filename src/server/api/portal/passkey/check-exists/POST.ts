/**
 * POST /api/portal/passkey/check-exists
 *
 * Checks whether a passkey is registered for a given username WITHOUT
 * generating a challenge. This is safe to call on every keystroke for
 * availability checks — it does not interfere with the auth-options challenge.
 *
 * Body: { username: string }
 * Returns: { exists: boolean }
 */
import type { Request, Response } from 'express';
import { db } from '../../../../db/index.js';
import { users } from '../../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { sql } from 'drizzle-orm';
import { getTenant } from '../../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const { username } = req.body as { username?: string };
    if (!username?.trim()) return res.json({ exists: false });

    const tenant = getTenant(res);
    const u = username.trim();

    const rows = await db.select({ id: users.id }).from(users).where(eq(users.username, u));
    if (!rows.length) return res.json({ exists: false });

    const [passkeys] = await db.execute(sql.raw(
      `SELECT COUNT(*) as cnt FROM user_passkeys WHERE user_id = ${rows[0].id} AND tenant_id = ${tenant.id}`
    )) as unknown as [{ cnt: number }[]];

    res.json({ exists: (passkeys[0]?.cnt ?? 0) > 0 });
  } catch {
    res.json({ exists: false });
  }
}
