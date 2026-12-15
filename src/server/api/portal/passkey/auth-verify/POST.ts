/**
 * POST /api/portal/passkey/auth-verify
 *
 * Verifies a WebAuthn authentication assertion.
 * Body: { username: string, response: AuthenticationResponseJSON }
 * On success, issues a portal session token identical to the passcode flow.
 */
import type { Request, Response } from 'express';
import { verifyAuthenticationResponse } from '@simplewebauthn/server';
import { db } from '../../../../db/index.js';
import { users } from '../../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { sql } from 'drizzle-orm';
import { getTenant } from '../../../../middleware/tenant.js';
import { issuePortalToken } from '../../../../lib/portal-sessions.js';
import { logAudit } from '../../../../lib/audit.js';
import { authChallenges } from '../auth-options/POST.js';

const RP_ID_HEADER = 'x-forwarded-host';

export default async function handler(req: Request, res: Response) {
  try {
    const { username, response } = req.body as { username?: string; response?: unknown };
    if (!username?.trim()) return res.status(400).json({ error: 'USERNAME_REQUIRED' });
    if (!response) return res.status(400).json({ error: 'RESPONSE_REQUIRED' });

    const tenant = getTenant(res);
    const u = username.trim();
    const key = `${tenant.id}:${u}`;

    const stored = authChallenges.get(key);
    if (!stored || Date.now() > stored.expires) {
      authChallenges.delete(key);
      return res.status(400).json({ error: 'CHALLENGE_EXPIRED', message: 'Authentication challenge expired. Please try again.' });
    }

    // Look up user
    const rows = await db.select().from(users).where(eq(users.username, u));
    if (!rows.length) return res.status(401).json({ error: 'INVALID_CREDENTIALS' });
    const user = rows[0];
    if (!user.active) return res.status(401).json({ error: 'ACCOUNT_INACTIVE' });

    // Look up passkey
    const [passkeys] = await db.execute(sql.raw(
      `SELECT id, credential_id, public_key, counter, transports FROM user_passkeys WHERE user_id = ${user.id} AND tenant_id = ${tenant.id} LIMIT 1`
    )) as unknown as [{ id: number; credential_id: string; public_key: string; counter: number; transports: string | null }[]];

    if (!passkeys.length) return res.status(401).json({ error: 'NO_PASSKEY' });
    const pk = passkeys[0];

    // eslint-disable-next-line security/detect-object-injection
    const rpId = (req.headers[RP_ID_HEADER] as string | undefined)?.split(':')[0] ?? req.hostname;
    const expectedOrigin = `https://${rpId}`;

    const verification = await verifyAuthenticationResponse({
      response: response as Parameters<typeof verifyAuthenticationResponse>[0]['response'],
      expectedChallenge: stored.challenge,
      expectedOrigin,
      expectedRPID: rpId,
      credential: {
        id: pk.credential_id,
        publicKey: Buffer.from(pk.public_key, 'base64'),
        counter: pk.counter,
        transports: (pk.transports ?? '').split(',').filter(Boolean) as AuthenticatorTransport[],
      },
      requireUserVerification: false,
    });

    authChallenges.delete(key);

    if (!verification.verified) {
      logAudit(req, res, { action: 'LOGIN_FAIL', entityType: 'portal', usernameOverride: u, newValue: { reason: 'passkey_verify_failed' } });
      return res.status(401).json({ error: 'VERIFICATION_FAILED', message: 'Biometric verification failed.' });
    }

    // Update counter
    await db.execute(sql.raw(
      `UPDATE user_passkeys SET counter = ${verification.authenticationInfo.newCounter} WHERE id = ${pk.id}`
    ));

    logAudit(req, res, { action: 'LOGIN_SUCCESS', entityType: 'portal', entityId: String(user.id), usernameOverride: u, newValue: { method: 'passkey' } });

    const token = await issuePortalToken(tenant.id, user.username, user.role);
    const stampOut = user.stampNumber ?? null;
    const productLinesOut = user.productLines ?? null;
    res.json({ ok: true, username: user.username, role: user.role, stampNumber: stampOut, productLines: productLinesOut, token });
  } catch (err) {
    res.status(500).json({ error: 'SERVER_ERROR', message: String(err) });
  }
}
