/**
 * status-report.ts
 *
 * Daily build report for the Admin → System Status tab.
 * Update this file each session — admin.tsx imports it directly.
 *
 * Last updated: October 27, 2026 — Rev 1.5 "Product Lines"
 */

export const STATUS_REPORT_DATE = 'December 15, 2026 — Rev 1.7 "ExcelJS Migration + IT Security"';

// ── Session Log ────────────────────────────────────────────────────────────────
// Add one row per session, newest first. Keep the last 7.
export interface SessionLogEntry {
  date: string;
  summary: string;
}

export const SESSION_LOG: SessionLogEntry[] = [
  { date: 'Dec 15', summary: 'Rev 1.7 "ExcelJS Migration + IT Security" — xlsx CVE permanently closed: uninstalled xlsx (SheetJS), installed exceljs (MIT) · Migrated 4 files: exporter.ts (13-sheet nightly compliance workbook), records-request/POST.ts (4-sheet per-S/N build records), wo-rev-template-GET.ts (protected template), task-planning-template-GET.ts (protected template) · Also migrated project-export/POST.ts (full DB snapshot) · Sheet protection preserved via ExcelJS ws.protect() · All 5 endpoints verified · 330 SAST medium false positives remain suppressed · 0 SAST high · 0 SAST critical · Platform bumped v3.3.0 → v3.4.0' },
  { date: 'Nov 6',  summary: 'Rev 1.6 "Multi-Tech Clock-Out" — Auto-close all open entries on first COMPLETE clock-out · applies to all modes: standard task, shop-ncr, rec-ncr, WO tracker · match key: ncrNumber (NCR modes) or aircraftNumber+taskNumber (standard) · all auto-closed entries share same dateTimeOut timestamp · CLOCK_OUT_AUTO audit log entries · frontend toast notice with dynamic count · NCR repair time capture confirmed: ncrNumber written at clock-in for both shop-ncr and rec-ncr modes · Step 5 NCR gate permanently deferred · schema gap closed: migrate-core-tables.ts covers all 15 base tables · AWS migration audit completed' },
  { date: 'Oct 27', summary: 'Rev 1.5 "Product Lines" — Phase 1–3 + Admin infra · product_line column on task_planning / task_timesheets / aircraft / work_orders · product_lines on users · tenant_product_lines config table · Product Lines panel in System Status tab · Users tab product line chip picker · import templates enriched (task-planning, wo-rev, aircraft) · workforce-baseline + safety-baseline import modes · Instructions updated · System Status page updated · 0 open issues' },
  { date: 'Oct 27', summary: 'Pre-build audit · Fixed missing next-id route registration for employee-training · Fixed Footer version stamp v3.0.0 → v3.2.0 · Fixed username label in Task Timesheet + WO Tracker login gates · Fixed instructions Step 2 "full name" → "username"' },
  { date: 'Oct 4',  summary: 'Rev 1.4 "Clean House" — Planning report email fixed · COMPLIANCE_RECIPIENTS_1 configured (Slot 1 internal) + PLANNING_REPORT_EMAIL (Slot 2 client) · All systems green · 0 open issues · 8 secrets configured · nightly export healthy · BQ sync healthy' },
  { date: 'Oct 4',  summary: 'Full pre-demo audit · WO Planner renamed to WO Planning · Admin + Planning buttons color-consistent · MRO Demo header status buttons confirmed · System Status updated' },
  { date: 'Oct 1',  summary: 'Nightly compliance export live · 11 tables · midnight UTC · 90-day archive · email delivery · AS9100 Rev D Clause 7.5 + FAA Part 145 · Instructions tab updated · System Status card added' },
  { date: 'Sep 30', summary: 'Admin PinGate session bypass fixed · role default changed from "admin" to "" · stale sessionStorage no longer grants silent access · System Status now always requires fresh owner login' },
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
      { item: 'Published commit',                     status: 'live',  note: '8dfd73b — Rev 1.4 · Rev 1.5 in progress' },
    ],
  },
  {
    icon: '📄',
    title: 'Pages & Routes',
    rows: [
      { item: '17+ pages total',                                    status: 'live' },
      { item: '/gdash — G-Dash overhead monitor',                   status: 'live',  note: 'All 7 panels, 60s poll · stacked bar qty buckets' },
      { item: '/metrics — Pulse-Dash',                              status: 'live',  note: '7 KPI panels + 4 inventory pills · DO NOT MODIFY' },
      { item: '/kpis-dash — KPIs Dashboard',                        status: 'live',  note: 'Performance tab live · Workforce + Safety tabs live-wired · 3 tabs' },
      { item: '/planning — Product Planning',                       status: 'live',  note: '4 tabs: Aircraft / Tasks / WOs / Records' },
      { item: '/wo-template — WO Planning',                         status: 'live',  note: '7-step workflow · button color matched to primary' },
      { item: '/admin — Admin Panel',                               status: 'live',  note: '9 tabs · role + master key gated · System Status owner-only · KPI Data tab live' },
      { item: '/tenant-admin — Super-Admin Portal',                 status: 'live' },
      { item: '/inventory — Rec Inspection (Stage 1)',              status: 'live',  note: 'receiving role · writes receiving_inspection + inventory_tracker' },
      { item: '/stockroom — Stockroom (Stage 2)',                   status: 'live',  note: 'stockroom + admin roles · Confirm / Move to Shop / Move to Staging' },
      { item: '/reports/rec-inspection — Rec Inspection Report',   status: 'live',  note: 'Read-only audit log · Stage 3' },
      { item: '/reports/stockroom-movement — Inventory Report',    status: 'live',  note: 'Period filters · S/N dropdown · search · CSV export · Stage 3' },
    ],
  },
  {
    icon: '🗄️',
    title: 'Database & BigQuery',
    rows: [
      { item: 'MySQL — Drizzle ORM',                                        status: 'live',  note: 'Source of truth · all data tenant-scoped' },
      { item: 'BigQuery mirror — 18 tables',                                status: 'live',  note: 'Schema v7 · 60s sync · watermarks in-memory' },
      { item: 'workforce_events table',                                     status: 'live',  note: 'Admin-entered · KPI Workforce Attrition tab data source' },
      { item: 'safety_events table',                                        status: 'live',  note: 'Admin-entered · KPI Safety & OSHA tab data source' },
      { item: 'performance_metrics table',                                  status: 'live',  note: 'One row per metric per tenant · upserted in place' },
      { item: 'tenant_product_lines table',                                 status: 'live',  note: 'Canonical product line config per tenant · drives all dropdowns' },
      { item: 'product_line column — task_planning, task_timesheets, aircraft, work_orders', status: 'live', note: 'VARCHAR(50) NULL · non-breaking · null = unassigned' },
      { item: 'product_lines column — users',                               status: 'live',  note: 'VARCHAR(200) NULL · comma-separated · null = all lines' },
      { item: 'inventory_tracker — qty buckets',                            status: 'live',  note: 'qtyStockRoom / qtyShop / qtyStaging / qtyQuarantine' },
      { item: 'Nightly compliance export — 11 tables',                      status: 'live',  note: 'Midnight UTC · CSV per table · 90-day retention' },
      { item: 'Compliance email delivery',                                  status: 'live',  note: 'Slot 1: COMPLIANCE_RECIPIENTS_1 · Slot 2: PLANNING_REPORT_EMAIL · AS9100 + FAA Part 145' },
      { item: 'Multi-tech clock-out — auto-close on first COMPLETE',          status: 'live',    note: 'All modes: standard task, shop-ncr, rec-ncr, WO · same dateTimeOut · CLOCK_OUT_AUTO audit · frontend toast with count' },
      { item: 'NCR repair time capture — ncrNumber written at clock-in',        status: 'live',    note: 'shop-ncr + rec-ncr modes · ncrNumber, aircraftSN, taskNumber auto-populated from NCR record · rework=true hardcoded' },
      { item: 'DB startup coverage — migrate-core-tables.ts',                   status: 'live',    note: '15 base tables now have CREATE TABLE IF NOT EXISTS at startup · idempotent · runs before all other migrations' },
      { item: 'BQ watermarks in-memory only',                                   status: 'pending', note: '🟡 Server restart triggers 30-day backfill — persist to DB when possible' },
      { item: 'inventory_tracker missing tenant_id column',                 status: 'pending', note: 'Currently scoped via aircraft S/N join · should be added' },
      { item: 'Add workforce_events + safety_events to Datastream stream',  status: 'pending', note: 'One-time GCP console step — new tables need explicit stream inclusion' },
    ],
  },
  {
    icon: '🏭',
    title: 'Product Line Architecture',
    rows: [
      { item: 'Phase 1 — Schema migration',                                 status: 'live',  note: 'product_line on 4 tables · product_lines on users · tenant_product_lines table' },
      { item: 'Phase 2 — Admin infrastructure',                             status: 'live',  note: 'Product Lines config panel in System Status · Users tab chip picker · 3 API endpoints' },
      { item: 'Phase 3 — Import template enrichment',                       status: 'live',  note: 'Optional product_line column on task-planning, wo-rev, aircraft · workforce-baseline + safety-baseline modes' },
      { item: 'Phase 4 — Admin KPI Data tab',                               status: 'live',  note: 'Workforce + Safety event logs · Performance metrics · 9th admin tab' },
      { item: 'Phase 5 — KPI dashboard live wiring',                        status: 'live',  note: 'All 3 tabs live · Performance + Workforce + Safety · 60s poll' },
      { item: 'Phase 6 — Module filtering',                                 status: 'live',  note: 'Aircraft/task ?line= filter at clock-in · Planning filter · Reports panel line filter · Metrics ?line= param' },
      { item: 'Phase 7 — GCP Datastream stream update',                     status: 'live',  note: 'workforce_events + safety_events added to TABLE_DEFS · BQ watermarks persisted to DB (survive restarts)' },
    ],
  },
  {
    icon: '🔐',
    title: 'Security & Auth',
    rows: [
      { item: 'BCrypt cost factor 12',                                      status: 'live' },
      { item: 'Rate limiting — auth 10/15min, API 300/min',                 status: 'live' },
      { item: 'Account lockout — 5 failures = 15min',                       status: 'live' },
      { item: 'Super-admin tokens — 256-bit, 4hr TTL',                      status: 'live' },
      { item: 'Portal session tokens — 256-bit, 8hr TTL',                   status: 'live' },
      { item: 'QR login — single-use, 10min expiry',                        status: 'live' },
      { item: 'WebAuthn / FIDO2 passkeys (Face ID · Touch ID)',             status: 'live',  note: 'user_passkeys table · 4 endpoints · one passkey per user' },
      { item: 'Admin PinGate — role default bypass patched',                status: 'fixed', note: 'Was defaulting to "admin" on missing sessionStorage key · now requires fresh login' },
    ],
  },
  {
    icon: '📊',
    title: 'Dashboards & Charts',
    rows: [
      { item: 'G-Dash — stacked bar qty buckets per aircraft',              status: 'live',  note: 'On Shelf (green) / In Shop (blue) / Staging (amber) / Quarantine (red)' },
      { item: 'Pulse-Dash — stacked bar qty buckets per aircraft',          status: 'live',  note: 'AircraftMetric interface patched · invStockRoom/invShop/invStaging fields added' },
      { item: 'KPIs-Dash — Performance tab',                                status: 'live',  note: 'Live data · 60s poll · productivity, first-pass, rework, open NCRs' },
      { item: 'KPIs-Dash — Workforce Attrition tab',                        status: 'live',  note: 'Live from workforce_events · headcount, new hires YTD, separations, attrition rate' },
      { item: 'KPIs-Dash — Safety & OSHA tab',                              status: 'live',  note: 'Live from safety_events · recordables YTD, days without incident, near misses, training compliance' },
    ],
  },
  {
    icon: '🔄',
    title: 'Pending / Next Steps',
    rows: [
      { item: 'Phase 6 — Module filtering by product line',                 status: 'live',  note: 'Clock-in ?line= filter · Planning filter · Reports panel line filter · Metrics ?line= param' },
      { item: 'Phase 7 — GCP Datastream stream update',                     status: 'live',  note: 'workforce_events + safety_events in TABLE_DEFS · bq_watermarks DB table persists watermarks across restarts' },
      { item: 'Update ReportsSection Looker Studio button URLs',            status: 'pending', note: 'Waiting on Looker Studio report URLs from user' },
      { item: 'Build Looker Studio reports',                                status: 'parked',  note: 'Scheduled — needed for G-Dash + ReportsSection buttons' },
      { item: 'GCP account consolidation under admin@shoptracksoft.com',    status: 'pending' },
      { item: 'Persist BQ watermarks to DB (survive server restarts)',      status: 'pending', note: 'Currently in-memory only — restart triggers 30-day backfill' },
      { item: 'Add tenant_id column to inventory_tracker',                  status: 'pending', note: 'Currently scoped via aircraft S/N join' },
      { item: 'Immutable audit log (FAA/AS9100/ITAR compliance)',            status: 'pending', note: 'Nightly export covers records retention · immutable log spec still needed' },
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
