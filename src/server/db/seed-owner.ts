/**
 * seed-owner.ts
 *
 * On server startup, if the `users` table is empty, auto-insert a default
 * admin account so the owner can log in immediately on a fresh deployment.
 *
 * The seeded account uses OWNER_USERNAME / OWNER_PASSCODE from secrets.
 * If those secrets are not set, a safe fallback ("admin" / "admin1234") is used
 * and a warning is printed to the console.
 *
 * The seeded account IS visible in the User Access tab and can be edited or
 * supplemented with additional accounts. It is NOT the same as the master key
 * bypass (which lives in the auth handlers and never touches the DB).
 */

import { db } from './client.js';
import { users } from './schema.js';
import { getSecret } from '#airo/secrets';
import { sql } from 'drizzle-orm';

export async function seedOwnerIfEmpty(): Promise<void> {
  try {
    const rows = await db.select({ count: sql<number>`COUNT(*)` }).from(users);
    const count = Number(rows[0]?.count ?? 0);

    if (count > 0) {
      // Table already has users — nothing to seed
      return;
    }

    const ownerUsername = getSecret('OWNER_USERNAME') ?? 'admin';
    const ownerPasscode = getSecret('OWNER_PASSCODE') ?? 'admin1234';

    if (!getSecret('OWNER_USERNAME') || !getSecret('OWNER_PASSCODE')) {
      console.warn(
        '[seed-owner] OWNER_USERNAME or OWNER_PASSCODE secret not set — ' +
          'seeding fallback admin account (username: admin, passcode: admin1234). ' +
          'Change this immediately via the User Access tab.'
      );
    }

    const row: typeof users.$inferInsert = {
      username: String(ownerUsername),
      badgeNumber: '0000',
      passcodeHash: String(ownerPasscode),
      role: 'admin',
      active: true,
    };
    await db.insert(users).values(row);

    console.log(
      `[seed-owner] Fresh DB detected — seeded admin account: "${ownerUsername}". ` +
        'Log in via /admin and add your team from the User Access tab.'
    );
  } catch (err) {
    // Non-fatal — log and continue; the master key bypass still works
    console.error('[seed-owner] Seed check failed (non-fatal):', err);
  }
}
