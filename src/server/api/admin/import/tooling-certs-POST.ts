/**
 * POST /api/admin/import/tooling-certs
 *
 * Bulk upsert tooling_certifications rows.
 * Upsert on toolId (unique key). Existing rows are updated.
 *
 * Body: { rows: Array<{ toolId, toolName, certificationDate?, expiryDate?, certifiedBy? }> }
 * Returns: { inserted, updated, skipped, errors, results }
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { toolingCertifications } from '../../../db/schema.js';
import { and, eq } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { logAudit } from '../../../lib/audit.js';

const MAX_ROWS = 1000;

interface ToolingRow {
  toolId:             string;
  toolName:           string;
  certificationDate?: string;
  expiryDate?:        string;
  certifiedBy?:       string;
}

interface RowResult {
  toolId:   string;
  status:   'inserted' | 'updated' | 'skipped' | 'error';
  message?: string;
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { rows } = req.body as { rows: ToolingRow[] };

    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ error: 'rows array required' });
    }
    if (rows.length > MAX_ROWS) {
      return res.status(400).json({ error: `Max ${MAX_ROWS} rows per import call` });
    }

    const results: RowResult[] = [];
    let inserted = 0, updated = 0, skipped = 0, errors = 0;

    for (const raw of rows) {
      const toolId            = raw.toolId?.toString().trim();
      const toolName          = raw.toolName?.toString().trim();
      const certificationDate = raw.certificationDate?.toString().trim() || null;
      const expiryDate        = raw.expiryDate?.toString().trim()        || null;
      const certifiedBy       = raw.certifiedBy?.toString().trim()       || null;

      if (!toolId || !toolName) {
        results.push({ toolId: toolId || '(blank)', status: 'error', message: 'toolId and toolName are required' });
        errors++;
        continue;
      }

      try {
        const existing = await db
          .select({ id: toolingCertifications.id })
          .from(toolingCertifications)
          .where(and(
            eq(toolingCertifications.tenantId, tenant.id),
            eq(toolingCertifications.toolId, toolId),
          ));

        if (existing.length === 0) {
          await db.insert(toolingCertifications).values({
            tenantId: tenant.id,
            toolId,
            toolName,
            certificationDate: certificationDate ?? undefined,
            expiryDate:        expiryDate        ?? undefined,
            certifiedBy:       certifiedBy       ?? undefined,
          });
          results.push({ toolId, status: 'inserted' });
          inserted++;
        } else {
          await db.update(toolingCertifications)
            .set({
              toolName,
              certificationDate: certificationDate ?? undefined,
              expiryDate:        expiryDate        ?? undefined,
              certifiedBy:       certifiedBy       ?? undefined,
            })
            .where(and(
              eq(toolingCertifications.tenantId, tenant.id),
              eq(toolingCertifications.toolId, toolId),
            ));
          results.push({ toolId, status: 'updated' });
          updated++;
        }
      } catch (rowErr) {
        results.push({ toolId, status: 'error', message: String(rowErr) });
        errors++;
      }
    }

    logAudit(req, res, {
      action:     'BULK_IMPORT_TOOLING_CERTS',
      entityType: 'tooling_certifications',
      entityId:   'bulk',
      newValue:   { inserted, updated, skipped, errors, total: rows.length },
    });

    res.json({ inserted, updated, skipped, errors, results });
  } catch (err) {
    res.status(500).json({ error: 'Bulk tooling-certs import failed', message: String(err) });
  }
}
