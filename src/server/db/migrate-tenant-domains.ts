/**
 * migrate-tenant-domains.ts
 *
 * Creates the `tenant_domains` table used by the tenant middleware for
 * custom-domain routing. Idempotent — safe to run on every startup.
 *
 * Schema:
 *   id          — auto-increment PK
 *   tenant_id   — FK to tenants.id
 *   domain      — the exact hostname (e.g. "acme.com", "portal.acme.com")
 *   verified    — 1 once DNS is confirmed pointing to this server
 *   created_at  — timestamp
 *
 * Indexes:
 *   UNIQUE on domain — the middleware does exact-match lookups
 *   INDEX on tenant_id — for listing all domains per tenant
 */
import { db } from './client.js';
import { sql } from 'drizzle-orm';

export async function migrateTenantDomains(): Promise<void> {
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS tenant_domains (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        tenant_id  INT          NOT NULL,
        domain     VARCHAR(253) NOT NULL,
        verified   TINYINT(1)   NOT NULL DEFAULT 0,
        created_at TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_tenant_domains_domain (domain),
        INDEX      idx_tenant_domains_tenant (tenant_id)
      )
    `);
    console.log('[migrate-tenant-domains] tenant_domains table ready');
  } catch (err) {
    console.error('[migrate-tenant-domains] Failed:', String(err));
  }
}
