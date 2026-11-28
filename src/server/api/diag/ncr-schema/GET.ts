import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';

export default async function handler(_req: Request, res: Response): Promise<void> {
  try {
    const [rows] = await (db as unknown as { execute: (sql: string, params: unknown[]) => Promise<unknown[]> }).execute(
      `SELECT COLUMN_NAME, DATA_TYPE, IS_NULLABLE, COLUMN_DEFAULT
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = 'qa_ncr_reports'
       ORDER BY ORDINAL_POSITION`,
      []
    ) as [Array<{ COLUMN_NAME: string; DATA_TYPE: string; IS_NULLABLE: string; COLUMN_DEFAULT: string | null }>];
    const names = rows.map(r => r.COLUMN_NAME);
    console.log('[DIAG] qa_ncr_reports columns:', JSON.stringify(names));
    const hasTenantId = names.some(n => n.toLowerCase().includes('tenant'));
    console.log('[DIAG] tenantId present:', hasTenantId);
    res.json({ table: 'qa_ncr_reports', columnCount: rows.length, hasTenantId, columns: names });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
}
