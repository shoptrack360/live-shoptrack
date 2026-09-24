/**
 * src/server/middleware/sanitize.ts
 *
 * Reusable express-validator sanitization chains for POST/PUT endpoints.
 *
 * Usage:
 *   import { sanitizeAuth, sanitizeUserBody, runValidation } from '../middleware/sanitize.js';
 *   app.post('/api/...', sanitizeAuth, runValidation, handler);
 */
import { body, validationResult, type ValidationChain } from 'express-validator';
import type { Request, Response, NextFunction } from 'express';

// ── Helper: run chains and short-circuit on first error ──────────────────────
export async function runValidation(req: Request, res: Response, next: NextFunction): Promise<void> {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    res.status(400).json({
      error: 'VALIDATION_ERROR',
      message: 'Input validation failed',
      details: errors.array().map(e => ({ field: (e as { path?: string }).path ?? 'unknown', msg: e.msg })),
    });
    return;
  }
  next();
}

// ── Auth endpoints (portal, ncr, admin, tenant-admin) ────────────────────────
export const sanitizeAuth: ValidationChain[] = [
  body('username')
    .trim()
    .stripLow()
    .isLength({ min: 1, max: 80 })
    .withMessage('username must be 1–80 characters'),
  body('passcode')
    .trim()
    .isLength({ min: 1, max: 200 })
    .withMessage('passcode must be 1–200 characters'),
];

// ── User management (admin users POST/PUT) ────────────────────────────────────
export const sanitizeUserBody: ValidationChain[] = [
  body('username').optional().trim().stripLow().isLength({ max: 80 }),
  body('badge_number').optional().trim().stripLow().isLength({ max: 40 }),
  body('passcode').optional().trim().isLength({ min: 6, max: 200 })
    .withMessage('passcode must be at least 6 characters'),
  body('role').optional().trim()
    .isIn(['admin', 'qa', 'tech', 'receiving'])
    .withMessage('role must be admin, qa, tech, or receiving'),
  body('active').optional().isBoolean(),
];

// ── Tenant management ─────────────────────────────────────────────────────────
export const sanitizeTenantBody: ValidationChain[] = [
  body('name').optional().trim().stripLow().isLength({ min: 1, max: 120 })
    .withMessage('name must be 1–120 characters'),
  body('slug').optional().trim().toLowerCase()
    .matches(/^[a-z0-9-]{2,80}$/)
    .withMessage('slug must be 2–80 lowercase alphanumeric/hyphen characters'),
  body('plan').optional().trim()
    .isIn(['starter', 'professional', 'enterprise'])
    .withMessage('plan must be starter, professional, or enterprise'),
  body('active').optional().isBoolean(),
  body('ownerUsername').optional().trim().stripLow().isLength({ min: 1, max: 80 }),
  body('ownerBadge').optional().trim().stripLow().isLength({ min: 1, max: 40 }),
  body('ownerPasscode').optional().trim().isLength({ min: 6, max: 200 }),
];

// ── Onboarding registration ───────────────────────────────────────────────────
export const sanitizeOnboardingBody: ValidationChain[] = [
  body('companyName').trim().stripLow().isLength({ min: 2, max: 120 })
    .withMessage('companyName must be 2–120 characters'),
  body('slug').trim().toLowerCase()
    .matches(/^[a-z0-9-]{2,80}$/)
    .withMessage('slug must be 2–80 lowercase alphanumeric/hyphen characters'),
  body('plan').optional().trim()
    .isIn(['starter', 'professional', 'enterprise'])
    .withMessage('plan must be starter, professional, or enterprise'),
  body('ownerUsername').trim().stripLow().isLength({ min: 1, max: 80 }),
  body('ownerBadge').trim().stripLow().isLength({ min: 1, max: 40 }),
  body('ownerPasscode').trim().isLength({ min: 6, max: 200 }),
  body('ownerEmail').optional().trim().isEmail().normalizeEmail()
    .withMessage('ownerEmail must be a valid email address'),
];

// ── Generic string field sanitizer (for misc POST/PUT bodies) ─────────────────
export const sanitizeStringFields = (fields: string[]): ValidationChain[] =>
  fields.map(f =>
    body(f).optional().trim().stripLow().isLength({ max: 500 })
      .withMessage(`${f} must be at most 500 characters`),
  );
