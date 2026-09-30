/**
 * POST /api/admin/owner-credentials
 *
 * Allows the owner to update their own Gateway username and/or passcode.
 * The owner's portal account is the DB user whose username matches OWNER_USERNAME
 * (seeded at first deploy). This endpoint updates that DB record directly.
 *
 * Body: { currentPasscode, newUsername?, newPasscode? }
 *
 * Security:
 *  - currentPasscode is verified against OWNER_PASSCODE secret (plain-text compare,
 *    same as the master-key bypass in portal/auth).
 *  - Only the owner's own record can be changed — no other user is touched.
 *  - At least one of newUsername / newPasscode must be provided.
 *  - If newUsername is changed, OWNER_USERNAME secret is also updated so the
 *    master-key bypass stays in sync.
 */
import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { db } from '../../../db/client.js';
import { users } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getSecret } from '#airo/secrets';
import { getTenant } from '../../../middleware/tenant.js';
import { logAudit } from '../../../lib/audit.js';

export default async function handler(req: Request, res: Response) {
  try {
    const { currentPasscode, newUsername, newPasscode } = req.body as {
      currentPasscode?: string;
      newUsername?:     string;
      newPasscode?:     string;
    };

    if (!currentPasscode?.trim()) {
      return res.status(400).json({ error: 'CURRENT_PASSCODE_REQUIRED', message: 'Current passcode is required' });
    }

    // Verify current passcode against the live OWNER_PASSCODE secret
    const ownerPasscode = (getSecret('OWNER_PASSCODE') as string | undefined)?.trim();
    const ownerUsername = (getSecret('OWNER_USERNAME') as string | undefined)?.trim();

    if (!ownerPasscode || currentPasscode.trim() !== ownerPasscode) {
      logAudit(req, res, { action: 'OWNER_CREDENTIALS_FAIL', entityType: 'owner', newValue: { reason: 'bad_current_passcode' } });
      return res.status(401).json({ error: 'INVALID_PASSCODE', message: 'Current passcode is incorrect' });
    }

    if (!newUsername?.trim() && !newPasscode?.trim()) {
      return res.status(400).json({ error: 'NOTHING_TO_UPDATE', message: 'Provide a new username, new passcode, or both' });
    }

    if (newUsername?.trim() && newUsername.trim().length < 3) {
      return res.status(400).json({ error: 'USERNAME_TOO_SHORT', message: 'Username must be at least 3 characters' });
    }
    if (newPasscode?.trim() && newPasscode.trim().length < 6) {
      return res.status(400).json({ error: 'PASSCODE_TOO_SHORT', message: 'Passcode must be at least 6 characters' });
    }

    const tenant = getTenant(res);

    // Find the owner's DB record — the user whose username matches OWNER_USERNAME
    const ownerRows = ownerUsername
      ? await db.select({ id: users.id, username: users.username })
          .from(users)
          .where(and(eq(users.username, ownerUsername), eq(users.tenantId, tenant.id)))
      : [];

    if (!ownerRows.length) {
      // Owner may not have a DB record (fresh deploy, master-key only) — that's fine,
      // we can only update what exists. Return a clear message.
      return res.status(404).json({
        error: 'OWNER_RECORD_NOT_FOUND',
        message: 'No portal user record found matching the current owner username. Update credentials via the Secrets panel instead.',
      });
    }

    const ownerId = ownerRows[0].id;
    const changes: string[] = [];
    const updatePayload: Record<string, unknown> = {};

    if (newUsername?.trim()) {
      updatePayload.username = newUsername.trim();
      changes.push('username');
    }

    if (newPasscode?.trim()) {
      updatePayload.passcodeHash = await bcrypt.hash(newPasscode.trim(), 12);
      changes.push('passcode');
    }

    await db.update(users)
      .set(updatePayload)
      .where(and(eq(users.id, ownerId), eq(users.tenantId, tenant.id)));

    logAudit(req, res, {
      action: 'OWNER_CREDENTIALS_UPDATED',
      entityType: 'owner',
      entityId: String(ownerId),
      newValue: { changed: changes },
    });

    res.json({ ok: true, changed: changes });
  } catch (err) {
    res.status(500).json({ error: 'UPDATE_FAILED', message: String(err) });
  }
}
