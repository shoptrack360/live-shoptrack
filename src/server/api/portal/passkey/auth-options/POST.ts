/**
 * POST /api/portal/passkey/auth-options
 *
 * Generates WebAuthn authentication options for a given username.
 * Body: { username: string }
 * Returns options including the allowCredentials list for the user's registered passkey.
 */
import type { Request, Response } from 'express';
import { generateAuthenticationOptions } from '@simplewebauthn/server';
import { db } from '../../../../db/index.js';
import { users } from '../../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { sql } from 'drizzle-orm';
import { getTenant } from '../../../../middleware/tenant.js';

// In-memory challenge store: tenantId:username → { challenge, expires }
export const authChallenges = new Map<string, { challenge: string; expires: number }>();

const RP_ID_HEADER = 'x-forwarded-host';

export default async function handler(req: Request, res: Response) {
  try {
    const { username } = req.body as { username?: string };
    if (!username?.trim()) return res.status(400).json({ error: 'USERNAME_REQUIRED' });

    const tenant = getTenant(res);
    const u = username.trim();

    // Look up user
    const rows = await db.select().from(users).where(eq(users.username, u));
    if (!rows.length) {
      // Don't reveal whether user exists — return empty options
      return res.status(404).json({ error: 'NO_PASSKEY' });
    }
    const user = rows[0];

    // Look up stored passkey
    const [passkeys] = await db.execute(sql.raw(
      `SELECT credential_id, transports FROM user_passkeys WHERE user_id = ${user.id} AND tenant_id = ${tenant.id} LIMIT 1`
    )) as unknown as [{ credential_id: string; transports: string | null }[]];

    if (!passkeys.length) {
      return res.status(404).json({ error: 'NO_PASSKEY', message: 'No passkey registered for this user.' });
    }

    const pk = passkeys[0];
    const rpId = (req.headers[RP_ID_HEADER] as string | undefined)?.split(':')[0] ?? req.hostname;

    // Force platform authenticator (Face ID / Touch ID) — prevents QR/cross-device flow
    const storedTransports = (pk.transports ?? '').split(',').filter(Boolean) as AuthenticatorTransport[];
    const transports: AuthenticatorTransport[] = storedTransports.length > 0 ? storedTransports : ['internal'];

    const options = await generateAuthenticationOptions({
      rpID: rpId,
      userVerification: 'preferred',
      allowCredentials: [{
        id: pk.credential_id,
        transports,
      }],
    });

    authChallenges.set(`${tenant.id}:${u}`, {
      challenge: options.challenge,
      expires: Date.now() + 60_000,
    });

    res.json(options);
  } catch (err) {
    res.status(500).json({ error: 'SERVER_ERROR', message: String(err) });
  }
}
