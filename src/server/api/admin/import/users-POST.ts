/**
 * POST /api/admin/import/users
 *
 * Bulk insert users. Passcodes are hashed in parallel batches of 10.
 *
 * Body: { rows: Array<{ username, badgeNumber, stampNumber?, passcode, role? }> }
 *
 * Behaviour per row:
 *   - If username does NOT exist → INSERT (hash passcode, store).
 *   - If username ALREADY exists → SKIP (report as 'skipped').
 *     (Use the normal PUT /api/admin/users/:id to update an existing user.)
 *
 * Returns:
 *   { inserted, skipped, errors, results: RowResult[] }
 *
 * Max 500 rows per call (bcrypt hashing is CPU-intensive).
 */
import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { db } from '../../../db/index.js';
import { users } from '../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { logAudit } from '../../../lib/audit.js';

const MAX_ROWS   = 500;
const BATCH_SIZE = 10;   // parallel bcrypt hashes per batch
const BCRYPT_COST = 12;

// Roles that require a stamp number
const STAMP_ROLES = ['tech', 'inspector', 'manufacturing_engineer', 'mrb_engineer'];

interface UserImportRow {
  username:     string;
  badgeNumber:  string;
  stampNumber?: string;
  passcode:     string;
  role?:        string;
}

interface RowResult {
  username: string;
  status: 'inserted' | 'skipped' | 'error';
  message?: string;
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { rows } = req.body as { rows: UserImportRow[] };

    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ error: 'rows array required' });
    }
    if (rows.length > MAX_ROWS) {
      return res.status(400).json({ error: `Max ${MAX_ROWS} rows per import call` });
    }

    // ── Phase 1: basic parse (username required; passcode validated later) ────
    const parsed: Array<{ row: UserImportRow; error?: string }> = rows.map(raw => {
      const username    = raw.username?.toString().trim();
      const badgeNumber = raw.badgeNumber?.toString().trim();
      const passcode    = raw.passcode?.toString().trim() || '';
      const role        = raw.role?.toString().trim() || 'tech';

      if (!username)    return { row: raw, error: 'username required' };
      if (!badgeNumber) return { row: raw, error: 'badgeNumber required' };
      return { row: { ...raw, username, badgeNumber, passcode, role } };
    });

    // ── Phase 2: check which usernames already exist ─────────────────────────
    const parsedOk = parsed.filter(v => !v.error);
    const allUsernames = parsedOk.map(v => v.row.username);

    const existingRows = allUsernames.length > 0
      ? await db
          .select({ username: users.username })
          .from(users)
          .where(eq(users.tenantId, tenant.id))
      : [];
    const existingSet = new Set(existingRows.map(r => r.username.toLowerCase()));

    // ── Phase 3: validate new rows (passcode required only for inserts) ───────
    const validated: Array<{ row: UserImportRow; error?: string }> = parsed.map(v => {
      if (v.error) return v; // already failed phase 1
      if (existingSet.has(v.row.username.toLowerCase())) return v; // will be skipped — no passcode needed
      // New user — require passcode and stamp
      if (!v.row.passcode) return { row: v.row, error: 'passcode required' };
      const role = v.row.role || 'tech';
      if (STAMP_ROLES.includes(role) && !v.row.stampNumber?.toString().trim()) {
        return { row: v.row, error: `stampNumber required for role "${role}"` };
      }
      return v;
    });

    // Only hash rows that will actually be inserted
    const toInsert = validated.filter(v => !v.error && !existingSet.has(v.row.username.toLowerCase()));

    const results: RowResult[] = [];
    let inserted = 0, skipped = 0, errors = 0;

    // Collect parse/validation errors first
    for (const v of validated) {
      if (v.error) {
        results.push({ username: v.row.username?.toString().trim() || '(blank)', status: 'error', message: v.error });
        errors++;
      }
    }

    // Mark already-existing users as skipped
    for (const v of validated) {
      if (!v.error && existingSet.has(v.row.username.toLowerCase())) {
        results.push({ username: v.row.username, status: 'skipped', message: 'Username already exists' });
        skipped++;
      }
    }

    // ── Phase 4: hash passcodes + insert new users ────────────────────────────
    // Hash + insert in batches
    for (let i = 0; i < toInsert.length; i += BATCH_SIZE) {
      const batch = toInsert.slice(i, i + BATCH_SIZE);

      // Hash all passcodes in this batch in parallel
      const hashed = await Promise.all(
        batch.map(v => bcrypt.hash(v.row.passcode, BCRYPT_COST))
      );

      for (let j = 0; j < batch.length; j++) {
        // eslint-disable-next-line security/detect-object-injection
        const v    = batch[j];
        // eslint-disable-next-line security/detect-object-injection
        const hash = hashed[j];
        const r    = v.row;

        try {
          await db.insert(users).values({
            tenantId:     tenant.id,
            username:     r.username,
            badgeNumber:  r.badgeNumber,
            stampNumber:  r.stampNumber?.toString().trim() || null,
            passcodeHash: hash,
            role:         r.role || 'tech',
            active:       1 as unknown as boolean,
          });
          results.push({ username: r.username, status: 'inserted' });
          inserted++;
        } catch (rowErr) {
          const msg = String(rowErr);
          results.push({
            username: r.username,
            status: 'error',
            message: msg.includes('Duplicate') || msg.includes('unique')
              ? 'Username already exists (race condition)'
              : msg,
          });
          errors++;
        }
      }
    }

    logAudit(req, res, {
      action:     'BULK_IMPORT_USERS',
      entityType: 'user',
      entityId:   'bulk',
      newValue:   { inserted, skipped, errors, total: rows.length },
    });

    res.json({ inserted, skipped, errors, results });
  } catch (err) {
    res.status(500).json({ error: 'Bulk user import failed', message: String(err) });
  }
}
