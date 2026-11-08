/**
 * rate-limit.ts — Centralized rate limiting for all API routes
 *
 * Two tiers:
 *  - authLimiter:    10 req / 15 min per IP  → auth endpoints only
 *  - apiLimiter:    300 req / 60 s  per IP  → all other /api/* routes
 *
 * express-rate-limit is pure JS — no native addons, Alpine-safe.
 */

import rateLimit from 'express-rate-limit';

// ── Auth limiter — strict ─────────────────────────────────────────────────────
// Covers: /api/portal/auth, /api/ncr/auth, /api/admin/admin-auth,
//         /api/admin/planner-auth
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,   // 15 minutes
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'TOO_MANY_ATTEMPTS',
    message: 'Too many login attempts. Please wait 15 minutes before trying again.',
  },
  skipSuccessfulRequests: false,
});

// ── Sign-verify limiter — for NCR step 5/6 stamp re-verification ────────────
// Separate bucket from authLimiter so sign-off attempts don't consume login quota.
export const signVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,   // 15 minutes
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'TOO_MANY_ATTEMPTS',
    message: 'Too many sign attempts. Please wait 15 minutes before trying again.',
  },
  skipSuccessfulRequests: true,
});

// ── General API limiter — permissive ─────────────────────────────────────────
// Protects against runaway polling / scraping without impacting normal use.
export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,         // 1 minute
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'RATE_LIMIT_EXCEEDED',
    message: 'Request rate limit exceeded. Please slow down.',
  },
  skipSuccessfulRequests: false,
});
