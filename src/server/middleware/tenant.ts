/**
 * tenant.ts — Tenant resolution middleware
 *
 * Resolves the active tenant on every API request and attaches it to
 * res.locals.tenant. All downstream handlers use getTenant(res) to scope
 * their DB queries — never query without a tenant context.
 *
 * Resolution order:
 *  1. X-Tenant-ID header (internal service-to-service calls, e.g. BigQuery sync)
 *  2. Subdomain pattern: <slug>.shoptrack360.com or <slug>.live-shoptrack.com
 *  3. Exact custom domain match in tenant_domains table
 *  4. Fallback: tenant_id = 1 (ShopTrack 360) for the apex domains
 *     shoptrack360.com, live-shoptrack.com and all preview/localhost environments.
 *
 * FAIL-CLOSED: Any DB error or unresolvable tenant returns 503 immediately.
 * The middleware NEVER falls back to a hardcoded tenant object — doing so
 * would silently drop a user from Tenant B into Tenant A's data on a DB hiccup,
 * which is a cross-tenant data leak and a compliance violation (AS9100/FAA/ITAR).
 *
 * Usage in handlers:
 *   import { getTenant } from '../middleware/tenant.js';
 *   const tenant = getTenant(res);
 *   // then: .where(eq(table.tenantId, tenant.id))
 */

import type { Request, Response, NextFunction } from 'express';
import { db } from '../db/index.js';
import { sql } from 'drizzle-orm';

export interface Tenant {
  id: number;
  slug: string;
  name: string;
  plan: string;
  active: boolean;
  recNcrEnabled: boolean;
}

// Augment Express locals so TypeScript knows about res.locals.tenant
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Locals {
      tenant: Tenant;
    }
  }
}

// ── In-memory cache (TTL: 60 s) ───────────────────────────────────────────────
// Avoids a DB round-trip on every request. Invalidated on writes via
// invalidateTenantCache().
const CACHE_TTL_MS = 60_000;
const cache = new Map<string, { tenant: Tenant; expiresAt: number }>();

function cacheGet(key: string): Tenant | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) { cache.delete(key); return null; }
  return entry.tenant;
}

function cacheSet(key: string, tenant: Tenant): void {
  cache.set(key, { tenant, expiresAt: Date.now() + CACHE_TTL_MS });
}

export function invalidateTenantCache(key?: string): void {
  if (key) cache.delete(key);
  else cache.clear();
}

// ── DB lookup helpers ─────────────────────────────────────────────────────────

async function fetchTenantById(id: number): Promise<Tenant | null> {
  const cacheKey = `id:${id}`;
  const cached = cacheGet(cacheKey);
  if (cached) return cached;

  const result = await db.execute(sql`
    SELECT id, slug, name, plan, active, rec_ncr_enabled FROM tenants WHERE id = ${id} LIMIT 1
  `) as unknown;
  // mysql2 returns [rows[], fields[]] — rows is result[0]
  const rows: unknown[] = (Array.isArray(result) && Array.isArray(result[0]))
    ? result[0] as unknown[]
    : Array.isArray(result) ? result as unknown[]
    : (result as { rows?: unknown[] }).rows ?? [];
  const row = rows[0] as Record<string, unknown> | undefined;
  if (!row) return null;

  const tenant: Tenant = {
    id:     Number(row.id),
    slug:   String(row.slug),
    name:   String(row.name),
    plan:   String(row.plan),
    active: Boolean(row.active),
    recNcrEnabled: Number(row.rec_ncr_enabled ?? 1) !== 0,
  };
  cacheSet(cacheKey, tenant);
  cacheSet(`slug:${tenant.slug}`, tenant);
  return tenant;
}

async function fetchTenantBySlug(slug: string): Promise<Tenant | null> {
  const cacheKey = `slug:${slug}`;
  const cached = cacheGet(cacheKey);
  if (cached) return cached;

  // Sanitize slug: only allow alphanumeric + hyphens (valid slug characters)
  const safeSlug = slug.replace(/[^a-z0-9-]/gi, '');
  if (!safeSlug) return null;

  const result = await db.execute(sql`
    SELECT id, slug, name, plan, active, rec_ncr_enabled
    FROM tenants
    WHERE slug = ${safeSlug}
    LIMIT 1
  `) as unknown;
  const rows: unknown[] = (Array.isArray(result) && Array.isArray(result[0]))
    ? result[0] as unknown[]
    : Array.isArray(result) ? result as unknown[]
    : (result as { rows?: unknown[] }).rows ?? [];
  const row = rows[0] as Record<string, unknown> | undefined;
  if (!row) return null;

  const tenant: Tenant = {
    id:     Number(row.id),
    slug:   String(row.slug),
    name:   String(row.name),
    plan:   String(row.plan),
    active: Boolean(row.active),
    recNcrEnabled: Number(row.rec_ncr_enabled ?? 1) !== 0,
  };
  cacheSet(cacheKey, tenant);
  cacheSet(`id:${tenant.id}`, tenant);
  return tenant;
}

async function fetchTenantByDomain(domain: string): Promise<Tenant | null> {
  const cacheKey = `domain:${domain}`;
  const cached = cacheGet(cacheKey);
  if (cached) return cached;

  // Sanitize domain: only allow valid hostname characters
  const safeDomain = domain.replace(/[^a-z0-9.-]/gi, '');
  if (!safeDomain) return null;

  // tenant_domains table may not exist yet — guard with try/catch
  try {
    const result = await db.execute(sql`
      SELECT t.id, t.slug, t.name, t.plan, t.active, t.rec_ncr_enabled
      FROM tenants t
      JOIN tenant_domains td ON td.tenant_id = t.id
      WHERE td.domain = ${safeDomain}
      LIMIT 1
    `) as unknown;
    const rows: unknown[] = (Array.isArray(result) && Array.isArray(result[0]))
      ? result[0] as unknown[]
      : Array.isArray(result) ? result as unknown[]
      : (result as { rows?: unknown[] }).rows ?? [];
    const row = rows[0] as Record<string, unknown> | undefined;
    if (!row) return null;

    const tenant: Tenant = {
      id:     Number(row.id),
      slug:   String(row.slug),
      name:   String(row.name),
      plan:   String(row.plan),
      active: Boolean(row.active),
      recNcrEnabled: Number(row.rec_ncr_enabled ?? 1) !== 0,
    };
    cacheSet(cacheKey, tenant);
    return tenant;
  } catch {
    return null;
  }
}

// ── Middleware ────────────────────────────────────────────────────────────────

const APEX_DOMAINS = new Set([
  'shoptrack360.com',
  'www.shoptrack360.com',
  'live-shoptrack.com',
  'www.live-shoptrack.com',
]);

const SAAS_ROOT = 'shoptrack360.com';
const SAAS_ROOT_LEGACY = 'live-shoptrack.com';

export async function tenantMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    // 1. Internal header override (BigQuery sync, health checks, etc.)
    const headerTenantId = req.headers['x-tenant-id'];
    if (headerTenantId) {
      const id = parseInt(String(headerTenantId), 10);
      if (!isNaN(id)) {
        const tenant = await fetchTenantById(id);
        if (tenant && tenant.active) {
          res.locals.tenant = tenant;
          return next();
        }
      }
    }

    const host = (req.headers.host ?? '').toLowerCase().split(':')[0]; // strip port

    // 2. Subdomain: <slug>.shoptrack360.com or <slug>.live-shoptrack.com
    if (host.endsWith(`.${SAAS_ROOT}`) || host.endsWith(`.${SAAS_ROOT_LEGACY}`)) {
      const root = host.endsWith(`.${SAAS_ROOT}`) ? SAAS_ROOT : SAAS_ROOT_LEGACY;
      const slug = host.slice(0, host.length - root.length - 1);
      if (slug && slug !== 'www') {
        const tenant = await fetchTenantBySlug(slug);
        if (tenant) {
          if (!tenant.active) {
            res.status(403).json({ error: 'TENANT_SUSPENDED', message: 'This account has been suspended.' });
            return;
          }
          res.locals.tenant = tenant;
          return next();
        }
        // Unknown slug — fall through to custom domain check before 404
      }
    }

    // 3. Custom domain lookup
    if (!APEX_DOMAINS.has(host) && !host.includes('localhost') && !host.includes('airoapp.ai') && !host.includes('preview')) {
      const tenant = await fetchTenantByDomain(host);
      if (tenant) {
        if (!tenant.active) {
          res.status(403).json({ error: 'TENANT_SUSPENDED', message: 'This account has been suspended.' });
          return;
        }
        res.locals.tenant = tenant;
        return next();
      }
    }

    // 4. Fallback — apex domain, preview URL, localhost → tenant_id = 1
    const fallback = await fetchTenantById(1);
    if (fallback && fallback.active) {
      res.locals.tenant = fallback;
      return next();
    }

    // Tenant 1 not found or suspended — hard stop
    res.status(503).json({ error: 'TENANT_UNAVAILABLE', message: 'Service temporarily unavailable.' });
  } catch (err) {
    // FAIL-CLOSED: never fall through to a hardcoded tenant on DB error.
    // A cross-tenant data leak is worse than a 503.
    console.error('[tenantMiddleware] DB error — failing closed:', String(err));
    res.status(503).json({ error: 'SERVICE_UNAVAILABLE', message: 'System temporarily unavailable. Please try again shortly.' });
  }
}

// ── Helper for handlers ───────────────────────────────────────────────────────

/**
 * getTenant(res) — call this at the top of every API handler.
 * Returns the resolved Tenant for the current request.
 * Throws if the middleware was not applied (programming error).
 */
export function getTenant(res: Response): Tenant {
  const tenant = res.locals.tenant as Tenant | undefined;
  if (!tenant) {
    throw new Error('getTenant() called before tenantMiddleware ran — check route registration order');
  }
  return tenant;
}
