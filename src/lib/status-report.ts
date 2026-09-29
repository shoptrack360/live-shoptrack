/**
 * status-report.ts
 *
 * Daily build report for the Admin → System Status tab.
 * Update this file each session — admin.tsx imports it directly.
 *
 * Last updated: September 29, 2026
 */

export const STATUS_REPORT_DATE = 'September 29, 2026';

// ── Session Log ────────────────────────────────────────────────────────────────
// Add one row per session, newest first. Keep the last 7.
export interface SessionLogEntry {
  date: string;
  summary: string;
}

export const SESSION_LOG: SessionLogEntry[] = [
  { date: 'Sep 29', summary: 'Fixed aircraft_summary.updated_at migration · BQ watermark live · Added daily status report · Patched fail-open → fail-closed in tenant middleware' },
  { date: 'Sep 27', summary: 'SSR hydration flash eliminated · hydrated flag + CSS masking on passcode field · QR tab hidden on desktop' },
  { date: 'Sep 26', summary: 'Custom domain shoptrack360.com connected · tenant_domains table + white-label domain verification' },
  { date: 'Sep 25', summary: 'Multi-tenant onboarding flow · /api/onboarding/register · demo data seed · welcome email' },
  { date: 'Sep 24', summary: 'GCP BigQuery mirror wired · 18 tables · schema v6 · pure HTTP REST (no glibc) · BQ sync running' },
  { date: 'Sep 23', summary: 'G-Dash /gdash live · 7 panels · productivity gauge + task donut + hours/inventory bars · 60s poll' },
  { date: 'Sep 22', summary: 'Project scaffolded · MySQL + Drizzle · auth (bcrypt 12) · rate limiting · super-admin tokens · QR login' },
];

// ── Status Sections ────────────────────────────────────────────────────────────
export interface ReportRow {
  item: string;
  status: 'live' | 'fixed' | 'pending' | 'parked' | 'done';
  note?: string;
}

export interface ReportSection {
  icon: string;
  title: string;
  rows: ReportRow[];
}

export const STATUS_REPORT: ReportSection[] = [
  {
    icon: '🌐',
    title: 'Live Infrastructure',
    rows: [
      { item: 'Primary domain — shoptrack360.com',    status: 'live' },
      { item: 'Legacy domain — live-shoptrack.com',   status: 'live' },
      { item: 'Build',                                status: 'live',  note: 'Clean — 0 errors' },
      { item: 'Published commit',                     status: 'live',  note: '3e88bea' },
    ],
  },
  {
    icon: '📄',
    title: 'Pages & Routes',
    rows: [
      { item: '17 pages total',                       status: 'live' },
      { item: '/gdash — G-Dash overhead monitor',     status: 'live',  note: 'All 7 panels, 60s poll' },
      { item: '/metrics — Pulse-Dash',                status: 'live',  note: '7 KPI panels, DO NOT MODIFY' },
      { item: '/planning — Product Planning',         status: 'live',  note: '4 tabs: Aircraft / Tasks / WOs / Records' },
      { item: '/admin — Admin Panel',                 status: 'live',  note: '5 tabs, role + master key gated' },
      { item: '/tenant-admin — Super-Admin Portal',   status: 'live' },
    ],
  },
  {
    icon: '🗄️',
    title: 'Database & BigQuery',
    rows: [
      { item: 'MySQL — Drizzle ORM',                  status: 'live',  note: 'Source of truth' },
      { item: 'BigQuery mirror — 18 tables',          status: 'live',  note: 'Schema v6 · 60s sync · 0 errors' },
      { item: 'aircraft_summary.updated_at migration',status: 'fixed', note: 'db.execute(sql.raw()) + information_schema pre-check' },
      { item: 'migrate-ncr.ts — aircraft_summary CREATE TABLE', status: 'fixed', note: 'updated_at included on fresh installs' },
      { item: 'Tenant middleware — fail-closed on DB error',  status: 'fixed', note: 'Was fail-open to tenant 1 · Now returns 503 · No cross-tenant data leak possible' },
    ],
  },
  {
    icon: '🔐',
    title: 'Security & Auth',
    rows: [
      { item: 'BCrypt cost factor 12',                status: 'live' },
      { item: 'Rate limiting — auth 10/15min, API 300/min', status: 'live' },
      { item: 'Account lockout — 5 failures = 15min', status: 'live' },
      { item: 'Super-admin tokens — 256-bit, 4hr TTL',status: 'live' },
      { item: 'Portal session tokens — 256-bit, 8hr TTL', status: 'live' },
      { item: 'QR login — single-use, 10min expiry',  status: 'live' },
    ],
  },
  {
    icon: '🔄',
    title: 'Pending / Next Steps',
    rows: [
      { item: 'G-Dash module bar button → Looker Studio URL',              status: 'pending', note: 'Waiting on URL from user' },
      { item: 'ReportsSection G-Dash button disposition',                  status: 'pending', note: 'Remove or update to Looker Studio URL?' },
      { item: 'Build Looker Studio report',                                status: 'parked',  note: 'Scheduled later this week' },
      { item: 'GCP account consolidation under admin@shoptracksoft.com',   status: 'pending' },
      { item: 'Swap client email into COMPLIANCE_RECIPIENTS slot 2',       status: 'pending' },
      { item: 'Migrate GCP service account to data@live-shoptrack.com',    status: 'pending' },
      { item: 'Immutable audit log (FAA/AS9100/ITAR compliance)',           status: 'parked',  note: 'Spec saved' },
      { item: 'resolveRevForSN → timesheet dropdowns + metrics',           status: 'pending' },
      { item: 'Bulk aircraft S/N import endpoint',                         status: 'pending' },
      { item: 'aircraft_summary hour columns (total_actual / rework / planned)', status: 'pending', note: 'Needed for Looker Studio' },
    ],
  },
];

// ── Badge config ───────────────────────────────────────────────────────────────
export const STATUS_BADGE: Record<ReportRow['status'], { label: string; color: string }> = {
  live:    { label: 'LIVE',    color: 'hsl(var(--portal-status-green))' },
  fixed:   { label: 'FIXED',   color: 'hsl(var(--primary))' },
  done:    { label: 'DONE',    color: 'hsl(var(--portal-status-green))' },
  pending: { label: 'PENDING', color: 'hsl(var(--portal-status-amber, 38 92% 50%))' },
  parked:  { label: 'PARKED',  color: 'hsl(var(--muted-foreground))' },
};
