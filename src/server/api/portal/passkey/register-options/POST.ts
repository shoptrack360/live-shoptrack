/**
 * POST /api/portal/passkey/register-options
 *
 * Generates WebAuthn registration options for the currently logged-in portal user.
 * Requires a valid portal session token in the Authorization header.
 * Stores the challenge in a short-lived in-memory map (60s TTL).
 */
import type { Request, Response } from 'express';
import { generateRegistrationOptions } from '@simplewebauthn/server';
import { db } from '../../../../db/index.js';
import { users } from '../../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { validatePortalTokenAsync } from '../../../../lib/portal-sessions.js';
import { getTenant } from '../../../../middleware/tenant.js';

// In-memory challenge store: username → { challenge, expires }
export const registrationChallenges = new Map<string, { challenge: string; expires: number }>();

const RP_NAME = 'ShopTrack 360';
const RP_ID_HEADER = 'x-forwarded-host';

export default async function handler(req: Request, res: Response) {
  try {
    const token = (req.headers.authorization ?? '').replace('Bearer ', '').trim();
    const session = await validatePortalTokenAsync(token);
    if (!session) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Invalid or expired session' });

    const tenant = getTenant(res);
    const rows = await db.select().from(users).where(eq(users.username, session.username));
    if (!rows.length) return res.status(404).json({ error: 'USER_NOT_FOUND' });

    const user = rows[0];
    // eslint-disable-next-line security/detect-object-injection
    const rpId = (req.headers[RP_ID_HEADER] as string | undefined)?.split(':')[0] ?? req.hostname;

    const options = await generateRegistrationOptions({
      rpName: RP_NAME,
      rpID: rpId,
      userName: user.username,
      userDisplayName: user.username,
      userID: new TextEncoder().encode(String(user.id)),
      attestationType: 'none',
      authenticatorSelection: {
        residentKey: 'preferred',
        userVerification: 'preferred',
        authenticatorAttachment: 'platform',
      },
    });

    // Store challenge with 60s TTL
    registrationChallenges.set(`${tenant.id}:${user.username}`, {
      challenge: options.challenge,
      expires: Date.now() + 60_000,
    });

    res.json(options);
  } catch (err) {
    res.status(500).json({ error: 'SERVER_ERROR', message: String(err) });
  }
}
