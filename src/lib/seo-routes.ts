/**
 * Auto-synced registry of publicly-crawlable routes. Consumed by the
 * /sitemap.xml handler in src/server/sitemap.ts.
 *
 * DO NOT add or remove paths by hand. Static paths are mirrored here from
 * src/routes.tsx automatically whenever that file is edited (any manual
 * path edit would be overwritten on the next routes.tsx change). For sync
 * to pick up a route, its `path` must be a literal string starting with "/";
 * template literals and identifier refs are skipped, and dynamic-param routes
 * like "/products/:id" are excluded. The legal pages "/privacy" and "/terms"
 * are never listed here.
 *
 * The only fields safe to hand-edit are the per-entry metadata below, after a
 * sync:
 * - `priority` (0.0–1.0): Home = 1.0, main sections = 0.8, deep pages = 0.5.
 * - `changefreq` and `lastmod`.
 */

export interface SeoRoute {
  path: string;
  changefreq?:
    | "always"
    | "hourly"
    | "daily"
    | "weekly"
    | "monthly"
    | "yearly"
    | "never";
  priority?: number;
  lastmod?: string;
}

export const seoRoutes: SeoRoute[] = [
  { path: "/", changefreq: "weekly", priority: 1.0 },
  { path: "/timesheet", changefreq: "monthly", priority: 0.8 },
  { path: "/wo-tracker", changefreq: "monthly", priority: 0.8 },
  { path: "/admin", changefreq: "monthly", priority: 0.8 },
  { path: "/planning", changefreq: "monthly", priority: 0.8 },
  { path: "/planning/tf-product-structure", changefreq: "monthly", priority: 0.5 },
  { path: "/planning/qd-product-structure", changefreq: "monthly", priority: 0.5 },
  { path: "/ncr", changefreq: "monthly", priority: 0.8 },
  { path: "/qa-tracker", changefreq: "monthly", priority: 0.8 },
  { path: "/receiving", changefreq: "monthly", priority: 0.8 },
  { path: "/employee-training", changefreq: "monthly", priority: 0.8 },
  { path: "/tooling-cert", changefreq: "monthly", priority: 0.8 },
  { path: "/wo-template", changefreq: "monthly", priority: 0.8 },
  { path: "/tenant-admin", changefreq: "monthly", priority: 0.8 },
  { path: "/owner-360", changefreq: "monthly", priority: 0.8 },
  { path: "/onboarding", changefreq: "monthly", priority: 0.8 },
  { path: "/qr-login", changefreq: "monthly", priority: 0.8 },
  { path: "/qr-generate", changefreq: "monthly", priority: 0.8 },
  { path: "/system-status", changefreq: "monthly", priority: 0.8 },
  { path: "/metrics", changefreq: "monthly", priority: 0.8 },
  { path: "/gdash", changefreq: "monthly", priority: 0.8 },
  { path: "/kpis-dash", changefreq: "monthly", priority: 0.8 },
  { path: "/inventory", changefreq: "monthly", priority: 0.8 },
  { path: "/stockroom", changefreq: "monthly", priority: 0.8 },
  { path: "/reports/rec-inspection", changefreq: "monthly", priority: 0.5 },
  { path: "/reports/stockroom-movement", changefreq: "monthly", priority: 0.5 },
  { path: "/reports/rec-ncr", changefreq: "monthly", priority: 0.5 },
  { path: "/reports/inventory", changefreq: "monthly", priority: 0.5 },
  { path: "/team-hours-report", changefreq: "monthly", priority: 0.8 },
  { path: "/timesheet-dashboard", changefreq: "monthly", priority: 0.8 },
  { path: "/ncr-dashboard", changefreq: "monthly", priority: 0.8 },
  { path: "/support-kb", changefreq: "monthly", priority: 0.8 },
  { path: "/platform-guide", changefreq: "monthly", priority: 0.8 },
  { path: "/reports", changefreq: "monthly", priority: 0.8 },
  { path: "/pir-book", changefreq: "monthly", priority: 0.8 },
  { path: "/delivery-readiness", changefreq: "monthly", priority: 0.8 },
  { path: "/system-overview", changefreq: "monthly", priority: 0.8 },
  { path: "/instructions", changefreq: "monthly", priority: 0.8 },
  { path: "/hub-prototype", changefreq: "monthly", priority: 0.8 },
  { path: "/mro-dashboard", changefreq: "monthly", priority: 0.8 },
  { path: "/wo-library", changefreq: "monthly", priority: 0.8 },
];
