/**
 * Passcode Migration Utility
 *
 * Runs once at server startup. Scans the users table for any rows whose
 * passcode_hash does not look like a bcrypt hash (i.e. plain-text legacy
 * passcodes stored before bcryptjs was introduced) and re-hashes them in place.
 *
 * A bcrypt hash always starts with "$2a$", "$2b$", or "$2y$".
 * Any value that does NOT start with "$2" is treated as plain text and hashed.
 *
 * Safe to run repeatedly — already-hashed rows are skipped.
 */

import bcrypt from 'bcryptjs';
import { db } from '../db/client.js';
import { users } from '../db/schema.js';
import { eq } from 'drizzle-orm';

const BCRYPT_PREFIX = '$2';

export async function migratePasscodes(): Promise<void> {
  try {
    const allUsers = await db.select({
      id:           users.id,
      username:     users.username,
      passcodeHash: users.passcodeHash,
    }).from(users);

    const plainTextUsers = allUsers.filter(
      (u) => !u.passcodeHash.startsWith(BCRYPT_PREFIX)
    );

    if (plainTextUsers.length === 0) {
      console.log('[auth/migrate] All passcodes are already hashed — nothing to do');
      return;
    }

    console.log(`[auth/migrate] Found ${plainTextUsers.length} plain-text passcode(s) — hashing now...`);

    for (const user of plainTextUsers) {
      const hashed = await bcrypt.hash(user.passcodeHash, 12);
      await db.update(users)
        .set({ passcodeHash: hashed })
        .where(eq(users.id, user.id));
      console.log(`[auth/migrate] Hashed passcode for user: ${user.username}`);
    }

    console.log(`[auth/migrate] Migration complete — ${plainTextUsers.length} passcode(s) hashed`);
  } catch (err) {
    // Non-fatal: log and continue — the server can still start
    console.error('[auth/migrate] Passcode migration failed:', err);
  }
}
