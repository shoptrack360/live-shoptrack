/**
 * POST /api/onboarding/register
 * Body: { companyName, slug, plan, ownerUsername, ownerBadge, ownerPasscode, ownerEmail? }
 * Creates tenant + owner user + seeds placeholder data + sends welcome email.
 */
import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { db } from '../../../db/client.js';
import { sql } from 'drizzle-orm';
import { sendEmail } from '../../../email.js';

function extractRows(result: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(result) && Array.isArray(result[0])) return result[0] as Array<Record<string, unknown>>;
  if (Array.isArray(result)) return result as Array<Record<string, unknown>>;
  return ((result as { rows?: unknown[] }).rows ?? []) as Array<Record<string, unknown>>;
}

function esc(s: string) { return s.replace(/'/g, "''"); }

export default async function handler(req: Request, res: Response) {
  try {
    const {
      companyName, slug, plan,
      ownerUsername, ownerBadge, ownerPasscode, ownerEmail,
    } = req.body as {
      companyName: string; slug: string; plan?: string;
      ownerUsername: string; ownerBadge: string; ownerPasscode: string;
      ownerEmail?: string;
    };

    // ── Validation ──────────────────────────────────────────────────────────
    if (!companyName?.trim()) return res.status(400).json({ error: 'FIELDS_REQUIRED', message: 'Company name is required' });
    if (!slug?.trim())        return res.status(400).json({ error: 'FIELDS_REQUIRED', message: 'Slug is required' });
    if (!ownerUsername?.trim()) return res.status(400).json({ error: 'FIELDS_REQUIRED', message: 'Username is required' });
    if (!ownerBadge?.trim())    return res.status(400).json({ error: 'FIELDS_REQUIRED', message: 'Badge number is required' });
    if (!ownerPasscode?.trim() || ownerPasscode.trim().length < 6) {
      return res.status(400).json({ error: 'PASSCODE_TOO_SHORT', message: 'Passcode must be at least 6 characters' });
    }

    const cleanSlug = slug.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-');
    const resolvedPlan = ['starter', 'professional', 'enterprise'].includes(plan ?? '') ? plan! : 'starter';
    const cleanName = companyName.trim();

    // ── Slug uniqueness ──────────────────────────────────────────────────────
    const existing = extractRows(await db.execute(sql.raw(
      `SELECT id FROM tenants WHERE slug = '${esc(cleanSlug)}' LIMIT 1`
    )));
    if (existing.length) {
      return res.status(409).json({ error: 'SLUG_TAKEN', message: `"${cleanSlug}" is already taken — please choose a different company slug` });
    }

    // ── Create tenant ────────────────────────────────────────────────────────
    await db.execute(sql.raw(
      `INSERT INTO tenants (slug, name, plan, active) VALUES ('${esc(cleanSlug)}', '${esc(cleanName)}', '${resolvedPlan}', 1)`
    ));
    const tenantRows = extractRows(await db.execute(sql.raw(
      `SELECT id FROM tenants WHERE slug = '${esc(cleanSlug)}' LIMIT 1`
    )));
    const tenantId = Number(tenantRows[0]?.id);

    // ── Create owner user ────────────────────────────────────────────────────
    const hash = await bcrypt.hash(ownerPasscode.trim(), 12);
    await db.execute(sql.raw(
      `INSERT INTO users (tenant_id, username, badge_number, passcode_hash, role, active)
       VALUES (${tenantId}, '${esc(ownerUsername.trim())}', '${esc(ownerBadge.trim())}', '${hash}', 'admin', 1)`
    ));

    // ── Seed placeholder aircraft ────────────────────────────────────────────
    await db.execute(sql.raw(
      `INSERT INTO aircraft (tenant_id, tail_number, model, status)
       VALUES
         (${tenantId}, 'N001XX', 'Demo Aircraft 1', 'active'),
         (${tenantId}, 'N002XX', 'Demo Aircraft 2', 'active')`
    ));

    // ── Seed placeholder tasks ───────────────────────────────────────────────
    await db.execute(sql.raw(
      `INSERT INTO tasks (tenant_id, task_number, description, category, active)
       VALUES
         (${tenantId}, 'T-001', 'Demo Inspection Task', 'inspection', 1),
         (${tenantId}, 'T-002', 'Demo Maintenance Task', 'maintenance', 1)`
    ));

    // ── Seed placeholder work orders ─────────────────────────────────────────
    await db.execute(sql.raw(
      `INSERT INTO work_orders (tenant_id, work_order_number, description, status)
       VALUES
         (${tenantId}, 'WO-0001', 'Demo Work Order', 'open')`
    ));

    // ── Welcome email (non-blocking) ─────────────────────────────────────────
    if (ownerEmail?.trim()) {
      sendEmail({
        to: ownerEmail.trim(),
        subject: `Welcome to Live-ShopTrack — ${cleanName} is ready`,
        html: `
          <div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:32px 24px;">
            <h1 style="font-size:22px;margin-bottom:8px;color:#0ea5e9;">Welcome to Live-ShopTrack</h1>
            <p style="color:#555;margin-bottom:24px;">Your portal for <strong>${cleanName}</strong> has been created and is ready to use.</p>
            <table style="width:100%;border-collapse:collapse;margin-bottom:24px;">
              <tr><td style="padding:8px 12px;background:#f4f8ff;border:1px solid #dde8f5;font-weight:700;width:140px;">Portal URL</td>
                  <td style="padding:8px 12px;border:1px solid #dde8f5;"><a href="https://live-shoptrack.com" style="color:#0ea5e9;">live-shoptrack.com</a></td></tr>
              <tr><td style="padding:8px 12px;background:#f4f8ff;border:1px solid #dde8f5;font-weight:700;">Username</td>
                  <td style="padding:8px 12px;border:1px solid #dde8f5;">${ownerUsername.trim()}</td></tr>
              <tr><td style="padding:8px 12px;background:#f4f8ff;border:1px solid #dde8f5;font-weight:700;">Plan</td>
                  <td style="padding:8px 12px;border:1px solid #dde8f5;text-transform:capitalize;">${resolvedPlan}</td></tr>
            </table>
            <p style="color:#888;font-size:13px;">Two demo aircraft and tasks have been seeded so you can explore the portal immediately. Replace them from the Admin panel whenever you're ready.</p>
            <hr style="border:none;border-top:1px solid #eee;margin:24px 0;">
            <p style="color:#aaa;font-size:12px;">Live-ShopTrack · Corporate Portal Hub</p>
          </div>
        `,
      }).catch(() => { /* non-blocking — ignore send errors */ });
    }

    res.status(201).json({ ok: true, tenantId, slug: cleanSlug, plan: resolvedPlan });
  } catch (err) {
    res.status(500).json({ error: 'REGISTER_ERROR', message: String(err) });
  }
}
