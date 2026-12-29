/**
 * src/server/middleware/security.ts
 *
 * Centralised security middleware stack:
 *   1. helmet   — HTTP security headers (CSP, X-Frame-Options, etc.)
 *   2. cors     — Origin whitelist locked to *.shoptrack360.com + *.live-shoptrack.com + custom domains
 *   3. requestId — X-Request-ID on every response for log correlation
 */
import helmet from 'helmet';
import cors, { type CorsOptions } from 'cors';
import { v4 as uuidv4 } from 'uuid';
import type { Request, Response, NextFunction } from 'express';

// ── 1. Helmet — HTTP security headers ────────────────────────────────────────
export const helmetMiddleware = helmet({
  // Content-Security-Policy
  contentSecurityPolicy: {
    directives: {
      defaultSrc:     ["'self'"],
      scriptSrc:      ["'self'", "'unsafe-inline'", "'unsafe-eval'",
                       'https://www.googletagmanager.com',
                       'https://www.google-analytics.com'],
      styleSrc:       ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc:        ["'self'", 'https://fonts.gstatic.com', 'data:'],
      imgSrc:         ["'self'", 'data:', 'blob:', 'https:'],
      connectSrc:     ["'self'", 'https://www.google-analytics.com',
                       'https://*.live-shoptrack.com',
                       'https://*.shoptrack360.com'],
      frameSrc:       ["'self'", 'https://lookerstudio.google.com',
                       'https://datastudio.google.com'],
      // Allow the GoDaddy builder shell to embed the published app in its preview iframe
      frameAncestors: ["'self'", 'https://*.c24.airoapp.ai'],
      objectSrc:      ["'none'"],
      baseUri:        ["'self'"],
      formAction:     ["'self'"],
      upgradeInsecureRequests: [],
    },
  },
  // X-Frame-Options: SAMEORIGIN (allows builder iframe; belt-and-suspenders alongside frameAncestors)
  frameguard: { action: 'sameorigin' },
  // X-Content-Type-Options: nosniff
  noSniff: true,
  // Referrer-Policy
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  // X-DNS-Prefetch-Control
  dnsPrefetchControl: { allow: false },
  // X-Download-Options
  ieNoOpen: true,
  // X-Permitted-Cross-Domain-Policies
  permittedCrossDomainPolicies: { permittedPolicies: 'none' },
  // Permissions-Policy (via custom header — helmet doesn't set this natively in v7)
  crossOriginEmbedderPolicy: false, // Looker Studio iframes need this off
});

// ── 2. CORS — locked to *.shoptrack360.com + *.live-shoptrack.com + localhost dev ──
// Also allows *.c24.airoapp.ai (builder shell) and *.preview.c24.airoapp.ai (preview iframe)
// Origin allowlist — pure string operations, no regex, to avoid ReDoS risk
function isAllowedOrigin(origin: string): boolean {
  // localhost / 127.0.0.1 (with optional port) — dev only
  if (origin === 'http://localhost' || origin === 'https://localhost') return true;
  if (origin === 'http://127.0.0.1' || origin === 'https://127.0.0.1') return true;
  if (origin.startsWith('http://localhost:') || origin.startsWith('https://localhost:')) return true;
  if (origin.startsWith('http://127.0.0.1:') || origin.startsWith('https://127.0.0.1:')) return true;
  // Production domains
  if (origin === 'https://live-shoptrack.com' || origin === 'https://shoptrack360.com') return true;
  if (origin.endsWith('.live-shoptrack.com') && origin.startsWith('https://')) return true;
  if (origin.endsWith('.shoptrack360.com') && origin.startsWith('https://')) return true;
  if (origin.endsWith('.preview.c24.airoapp.ai') && origin.startsWith('https://')) return true;
  if (origin.endsWith('.run.app') && origin.startsWith('https://')) return true;
  if ((process.env.ALLOWED_ORIGINS ?? '').split(',').map(o => o.trim()).filter(Boolean).includes(origin)) return true;
  if (origin.endsWith('.c24.airoapp.ai') && origin.startsWith('https://')) return true;
  if (origin.endsWith('.run.app') && origin.startsWith('https://')) return true;
  if ((process.env.ALLOWED_ORIGINS ?? '').split(',').map(o => o.trim()).filter(Boolean).includes(origin)) return true;
  return false;
}

const corsOptions: CorsOptions = {
  origin(origin, callback) {
    // Allow same-origin requests (no Origin header) and server-to-server calls
    if (!origin) return callback(null, true);
    if (isAllowedOrigin(origin)) return callback(null, true);
    callback(new Error(`CORS: origin not allowed — ${origin}`));
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Portal-User', 'X-Portal-Token', 'X-Request-ID'],
  exposedHeaders: ['X-Request-ID'],
  credentials: true,
  maxAge: 600, // 10-minute preflight cache
};

export const corsMiddleware = cors(corsOptions);

// ── 3. Permissions-Policy header (not covered by helmet v7) ──────────────────
export function permissionsPolicyMiddleware(req: Request, res: Response, next: NextFunction): void {
  res.setHeader(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
  );
  next();
}

// ── 4. X-Request-ID — attach a UUID to every request + response ──────────────
export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const id = (req.headers['x-request-id'] as string | undefined) ?? uuidv4();
  req.headers['x-request-id'] = id;
  res.setHeader('X-Request-ID', id);
  next();
}
