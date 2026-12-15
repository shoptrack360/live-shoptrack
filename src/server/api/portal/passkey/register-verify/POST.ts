/**
 * POST /api/portal/passkey/register-verify
 *
 * Verifies the WebAuthn registration response and stores the credential.
 * Replaces any existing passkey for this user (one passkey per user).
 */
import type { Request, Response } from 'express';
import { verifyRegistrationResponse } from '@simplewebauthn/server';
import { db } from '../../../../db/index.js';
import { users } from '../../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { sql } from 'drizzle-orm';
import { validatePortalTokenAsync } from '../../../../lib/portal-sessions.js';
import { getTenant } from '../../../../middleware/tenant.js';
import { registrationChallenges } from '../register-options/POST.js';
import { logAudit } from '../../../../lib/audit.js';

const RP_ID_HEADER = 'x-forwarded-host';

export default async function handler(req: Request, res: Response) {
  try {
    const token = (req.headers.authorization ?? '').replace('Bearer ', '').trim();
    const session = await validatePortalTokenAsync(token);
    if (!session) return res.status(401).json({ error: 'UNAUTHORIZED' });

    const tenant = getTenant(res);
    const key = `${tenant.id}:${session.username}`;
    const stored = registrationChallenges.get(key);

    if (!stored || Date.now() > stored.expires) {
      registrationChallenges.delete(key);
      return res.status(400).json({ error: 'CHALLENGE_EXPIRED', message: 'Registration challenge expired. Please try again.' });
    }

    // eslint-disable-next-line security/detect-object-injection
    const rpId = (req.headers[RP_ID_HEADER] as string | undefined)?.split(':')[0] ?? req.hostname;
    const expectedOrigin = `https://${rpId}`;

    const verification = await verifyRegistrationResponse({
      response: req.body,
      expectedChallenge: stored.challenge,
      expectedOrigin,
      expectedRPID: rpId,
      requireUserVerification: false,
    });

    registrationChallenges.delete(key);

    if (!verification.verified || !verification.registrationInfo) {
      return res.status(400).json({ error: 'VERIFICATION_FAILED', message: 'Passkey registration could not be verified.' });
    }

    const { credential } = verification.registrationInfo;

    // Look up user id
    const rows = await db.select().from(users).where(eq(users.username, session.username));
    if (!rows.length) return res.status(404).json({ error: 'USER_NOT_FOUND' });
    const user = rows[0];

    // Upsert — delete existing passkey for this user then insert new one
    await db.execute(sql.raw(`DELETE FROM user_passkeys WHERE user_id = ${user.id} AND tenant_id = ${tenant.id}`));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const cred = credential as any;
    await db.execute(sql.raw(`
      INSERT INTO user_passkeys
        (user_id, tenant_id, credential_id, public_key, counter, device_type, backed_up, transports)
      VALUES (
        ${user.id},
        ${tenant.id},
        '${credential.id.replace(/'/g, '')}',
        '${Buffer.from(credential.publicKey).toString('base64').replace(/'/g, '')}',
        ${credential.counter},
        '${((cred.deviceType ?? 'singleDevice') as string).replace(/'/g, '')}',
        ${cred.backedUp ? 1 : 0},
        '${(credential.transports ?? []).join(",").replace(/'/g, "")}'
      )
    `));

    logAudit(req, res, { action: 'PASSKEY_REGISTERED', entityType: 'user', entityId: String(user.id) });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'SERVER_ERROR', message: String(err) });
  }
}
