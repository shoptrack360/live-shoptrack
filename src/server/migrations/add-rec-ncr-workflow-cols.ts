/**
 * Migration: add missing workflow columns to rec_ncr_forms
 * Adds all step 1–6 sign-off fields, disposition, root cause,
 * corrective action, supersedes/supersededBy that were added to
 * the Drizzle schema after the table was initially created.
 * Safe to re-run — uses ADD COLUMN IF NOT EXISTS.
 */
import { db } from '../db/index.js';
import { sql } from 'drizzle-orm';

const alterStatements = [
  // Step 1
  "ALTER TABLE rec_ncr_forms ADD COLUMN IF NOT EXISTS step1_signed_by VARCHAR(128) NULL",
  "ALTER TABLE rec_ncr_forms ADD COLUMN IF NOT EXISTS step1_signed_at TIMESTAMP NULL",
  "ALTER TABLE rec_ncr_forms ADD COLUMN IF NOT EXISTS nc_detailed_desc TEXT NULL",
  // Step 2
  "ALTER TABLE rec_ncr_forms ADD COLUMN IF NOT EXISTS step2_signed_by VARCHAR(128) NULL",
  "ALTER TABLE rec_ncr_forms ADD COLUMN IF NOT EXISTS step2_signed_at TIMESTAMP NULL",
  "ALTER TABLE rec_ncr_forms ADD COLUMN IF NOT EXISTS disposition VARCHAR(64) NULL",
  "ALTER TABLE rec_ncr_forms ADD COLUMN IF NOT EXISTS disposition_notes TEXT NULL",
  // Step 3
  "ALTER TABLE rec_ncr_forms ADD COLUMN IF NOT EXISTS root_cause_category VARCHAR(64) NULL",
  "ALTER TABLE rec_ncr_forms ADD COLUMN IF NOT EXISTS root_cause_description TEXT NULL",
  "ALTER TABLE rec_ncr_forms ADD COLUMN IF NOT EXISTS step3_signed_by VARCHAR(128) NULL",
  "ALTER TABLE rec_ncr_forms ADD COLUMN IF NOT EXISTS step3_signed_at TIMESTAMP NULL",
  // Step 4
  "ALTER TABLE rec_ncr_forms ADD COLUMN IF NOT EXISTS corrective_action TEXT NULL",
  "ALTER TABLE rec_ncr_forms ADD COLUMN IF NOT EXISTS responsible_party VARCHAR(128) NULL",
  "ALTER TABLE rec_ncr_forms ADD COLUMN IF NOT EXISTS due_date VARCHAR(16) NULL",
  "ALTER TABLE rec_ncr_forms ADD COLUMN IF NOT EXISTS step4_signed_by VARCHAR(128) NULL",
  "ALTER TABLE rec_ncr_forms ADD COLUMN IF NOT EXISTS step4_signed_at TIMESTAMP NULL",
  // Step 5
  "ALTER TABLE rec_ncr_forms ADD COLUMN IF NOT EXISTS tech_stamp VARCHAR(64) NULL",
  "ALTER TABLE rec_ncr_forms ADD COLUMN IF NOT EXISTS step5_signed_by VARCHAR(128) NULL",
  "ALTER TABLE rec_ncr_forms ADD COLUMN IF NOT EXISTS step5_signed_at TIMESTAMP NULL",
  // Step 6
  "ALTER TABLE rec_ncr_forms ADD COLUMN IF NOT EXISTS qa_approval_stamp VARCHAR(64) NULL",
  "ALTER TABLE rec_ncr_forms ADD COLUMN IF NOT EXISTS step6_signed_by VARCHAR(128) NULL",
  "ALTER TABLE rec_ncr_forms ADD COLUMN IF NOT EXISTS step6_signed_at TIMESTAMP NULL",
  // Supersession
  "ALTER TABLE rec_ncr_forms ADD COLUMN IF NOT EXISTS supersedes VARCHAR(32) NULL",
  "ALTER TABLE rec_ncr_forms ADD COLUMN IF NOT EXISTS superseded_by VARCHAR(32) NULL",
];

async function run() {
  let ok = 0;
  let failed = 0;
  for (const stmt of alterStatements) {
    try {
      await db.execute(sql.raw(stmt));
      ok++;
    } catch (e) {
      console.error('FAILED:', stmt, '->', (e as Error).message);
      failed++;
    }
  }
  console.log(`Migration complete: ${ok} ok, ${failed} failed`);
}

run().catch(e => { console.error('Migration error:', e); process.exit(1); });
