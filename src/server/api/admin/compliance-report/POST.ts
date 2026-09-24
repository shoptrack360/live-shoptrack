/**
 * POST /api/admin/compliance-report
 *
 * Emails a CSV snapshot of either the Tooling Cert Status or Employee
 * Training Log to the configured compliance recipients.
 *
 * Body: { report: 'tooling-certs' | 'employee-training' }
 *
 * ── Recipient configuration ──────────────────────────────────────────────────
 * Replace the placeholder addresses below when a client is onboarded.
 * COMPLIANCE_RECIPIENTS is intentionally a two-slot array so both addresses
 * are always visible and easy to swap independently.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { toolingCertifications, employeeTraining } from '../../../db/schema.js';
import { asc } from 'drizzle-orm';
import { sendEmail } from '../../../email.js';

// ── Recipient placeholders — swap when client is onboarded ───────────────────
const COMPLIANCE_RECIPIENTS: [string, string] = [
  'admin@shoptracksoft.com',          // Recipient 1 — placeholder
  'admin@shoptracksoft.com',          // Recipient 2 — placeholder (replace with client address)
];
// ─────────────────────────────────────────────────────────────────────────────

function toCSV(rows: Record<string, unknown>[]): string {
  if (!rows.length) return '';
  const headers = Object.keys(rows[0]);
  const escape = (v: unknown) => {
    const s = v == null ? '' : String(v);
    return s.includes(',') || s.includes('"') || s.includes('\n')
      ? `"${s.replace(/"/g, '""')}"`
      : s;
  };
  return [
    headers.join(','),
    ...rows.map(r => headers.map(h => escape(r[h])).join(',')),
  ].join('\n');
}

function fmtDate(d: string | null | undefined): string {
  return d ?? '';
}

export default async function handler(req: Request, res: Response) {
  try {
    const { report } = req.body as { report?: string };

    if (report !== 'tooling-certs' && report !== 'employee-training') {
      return res.status(400).json({ error: 'report must be "tooling-certs" or "employee-training"' });
    }

    const now = new Date();
    const timestamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);

    let csvContent = '';
    let subjectLabel = '';
    let filename = '';

    if (report === 'tooling-certs') {
      const rows = await db
        .select()
        .from(toolingCertifications)
        .orderBy(asc(toolingCertifications.toolId));

      const mapped = rows.map(r => ({
        'Tool ID':          r.toolId,
        'Tool Name':        r.toolName,
        'Description':      r.description ?? '',
        'Cert Date':        fmtDate(r.certificationDate),
        'Expiry Date':      fmtDate(r.expiryDate),
        'Certified By':     r.certifiedBy ?? '',
        'Active':           r.active ? 'Yes' : 'No',
      }));

      csvContent  = toCSV(mapped);
      subjectLabel = 'Tooling Certification Status';
      filename     = `ShopTrack-Tooling-Cert-Status-${timestamp}.csv`;

    } else {
      const rows = await db
        .select()
        .from(employeeTraining)
        .orderBy(asc(employeeTraining.employeeName));

      const mapped = rows.map(r => ({
        'Training ID':   r.trainingId,
        'Employee':      r.employeeName,
        'Badge #':       r.badgeNumber ?? '',
        'Department':    r.department ?? '',
        'Task #':        r.taskNumber ?? '',
        'Course':        r.courseName ?? '',
        'Type':          r.trainingType ?? '',
        'Completed':     fmtDate(r.completionDate),
        'Expires':       fmtDate(r.expiryDate),
        'Instructor':    r.instructor ?? '',
        'Active':        r.active ? 'Yes' : 'No',
      }));

      csvContent  = toCSV(mapped);
      subjectLabel = 'Employee Training Log';
      filename     = `ShopTrack-Employee-Training-Log-${timestamp}.csv`;
    }

    const dateStr = now.toLocaleDateString('en-US', {
      month: 'long', day: 'numeric', year: 'numeric',
    });

    // Deduplicate recipients in case both slots are the same address
    const recipients = [...new Set(COMPLIANCE_RECIPIENTS.filter(Boolean))];

    const hasRows = csvContent.trim().length > 0;

    await sendEmail({
      to: recipients,
      subject: `[Live-ShopTrack] ${subjectLabel} — ${dateStr}`,
      fromName: 'Live-ShopTrack Compliance',
      sameDomainFallback: true,
      html: `
        <div style="font-family:monospace;font-size:13px;color:#111;">
          <p><strong>Live-ShopTrack — ${subjectLabel}</strong></p>
          <p>Report generated: ${now.toISOString()}</p>
          ${hasRows
            ? `<p>The attached CSV contains the current ${subjectLabel.toLowerCase()} snapshot exported from the portal.</p>`
            : `<p><em>No records found in the database at the time of this report. The table is currently empty.</em></p>`
          }
          <hr style="border:none;border-top:1px solid #ddd;margin:16px 0;" />
          <p style="font-size:11px;color:#888;">This report was sent from the Live-ShopTrack Compliance panel.</p>
        </div>
      `,
      text: `Live-ShopTrack — ${subjectLabel}\nGenerated: ${now.toISOString()}\n\n${hasRows ? `See attached CSV for the current ${subjectLabel.toLowerCase()} snapshot.` : 'No records found — the table is currently empty.'}`,
      ...(hasRows ? {
        attachments: [
          {
            filename,
            content: Buffer.from(csvContent, 'utf-8'),
            contentType: 'text/csv',
          },
        ],
      } : {}),
    });

    res.json({ ok: true, recipients, filename });
  } catch (err) {
    res.status(500).json({ error: 'Failed to send compliance report', message: String(err) });
  }
}
