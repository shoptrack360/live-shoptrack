/**
 * POST /api/admin/migrate/rec-ncr-cols
 * Check all columns and add any missing ones from the full schema.
 */
import type { Request, Response } from 'express';
import { db } from '../../../../db/index.js';
import { sql } from 'drizzle-orm';

// Full set of columns the schema expects
const ALL_NEEDED: Array<{ col: string; ddl: string }> = [
  { col: 'tenant_id',              ddl: 'INT NOT NULL DEFAULT 1' },
  { col: 'rec_path',               ddl: "VARCHAR(16) NOT NULL DEFAULT 'kit'" },
  { col: 'current_step',           ddl: 'INT NOT NULL DEFAULT 1' },
  { col: 'ncr_status',             ddl: "VARCHAR(32) NOT NULL DEFAULT 'OPEN'" },
  { col: 'supersedes',             ddl: 'VARCHAR(32) NULL' },
  { col: 'superseded_by',          ddl: 'VARCHAR(32) NULL' },
  { col: 'created_at',             ddl: 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' },
  { col: 'step1_signed_by',        ddl: 'VARCHAR(128) NULL' },
  { col: 'step1_signed_at',        ddl: 'TIMESTAMP NULL' },
  { col: 'nc_detailed_desc',       ddl: 'TEXT NULL' },
  { col: 'step2_signed_by',        ddl: 'VARCHAR(128) NULL' },
  { col: 'step2_signed_at',        ddl: 'TIMESTAMP NULL' },
  { col: 'disposition',            ddl: 'VARCHAR(64) NULL' },
  { col: 'disposition_notes',      ddl: 'TEXT NULL' },
  { col: 'root_cause_category',    ddl: 'VARCHAR(64) NULL' },
  { col: 'root_cause_description', ddl: 'TEXT NULL' },
  { col: 'step3_signed_by',        ddl: 'VARCHAR(128) NULL' },
  { col: 'step3_signed_at',        ddl: 'TIMESTAMP NULL' },
  { col: 'corrective_action',      ddl: 'TEXT NULL' },
  { col: 'responsible_party',      ddl: 'VARCHAR(128) NULL' },
  { col: 'due_date',               ddl: 'VARCHAR(16) NULL' },
  { col: 'step4_signed_by',        ddl: 'VARCHAR(128) NULL' },
  { col: 'step4_signed_at',        ddl: 'TIMESTAMP NULL' },
  { col: 'tech_stamp',             ddl: 'VARCHAR(64) NULL' },
  { col: 'step5_signed_by',        ddl: 'VARCHAR(128) NULL' },
  { col: 'step5_signed_at',        ddl: 'TIMESTAMP NULL' },
  { col: 'qa_approval_stamp',      ddl: 'VARCHAR(64) NULL' },
  { col: 'step6_signed_by',        ddl: 'VARCHAR(128) NULL' },
  { col: 'step6_signed_at',        ddl: 'TIMESTAMP NULL' },
];

export default async function handler(_req: Request, res: Response) {
  try {
    const raw = await db.execute(sql.raw("SHOW COLUMNS FROM rec_ncr_forms"));
    const rows: Array<{Field: string}> = Array.isArray(raw) && Array.isArray(raw[0])
      ? (raw[0] as Array<{Field: string}>)
      : (raw as unknown as Array<{Field: string}>);

    const existingCols = new Set(rows.map((r) => r.Field));
    const toAdd = ALL_NEEDED.filter(n => !existingCols.has(n.col));

    if (toAdd.length === 0) {
      return res.json({ ok: true, message: 'All columns present', existing: [...existingCols] });
    }

    const results: { col: string; ok: boolean; err?: string }[] = [];
    for (const { col, ddl } of toAdd) {
      try {
        await db.execute(sql.raw(`ALTER TABLE rec_ncr_forms ADD COLUMN \`${col}\` ${ddl}`));
        results.push({ col, ok: true });
      } catch (e) {
        results.push({ col, ok: false, err: (e as Error).message });
      }
    }

    const failed = results.filter(r => !r.ok);
    return res.json({
      ok: failed.length === 0,
      existing: [...existingCols],
      added: results.filter(r => r.ok).map(r => r.col),
      failedCols: failed.map(r => ({ col: r.col, err: r.err })),
    });
  } catch (e) {
    return res.status(500).json({ error: 'Migration failed', message: (e as Error).message });
  }
}
