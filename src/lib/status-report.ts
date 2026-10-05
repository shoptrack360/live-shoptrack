/**
 * status-report.ts
 *
 * Daily build report for the Admin → System Status tab.
 * Update this file each session — admin.tsx imports it directly.
 *
 * Last updated: October 4, 2026 — Rev 1.4 "Clean House"
 */

export const STATUS_REPORT_DATE = 'October 4, 2026 — Rev 1.4 "Clean House"';

// ── Session Log ────────────────────────────────────────────────────────────────
// Add one row per session, newest first. Keep the last 7.
export interface SessionLogEntry {
  date: string;
  summary: string;
}

export const SESSION_LOG: SessionLogEntry[] = [
  { date: 'Oct 4',  summary: 'Rev 1.4 "Clean House" — PRE-DEMO · Planning report email fixed · COMPLIANCE_RECIPIENTS_1 configured (Slot 1 internal) + PLANNING_REPORT_EMAIL (Slot 2 client) · All systems green · 0 open issues · 8 secrets configured · nightly export healthy · BQ sync healthy' },
  { date: 'Oct 4',  summary: 'Full pre-demo audit · KPIs-Dash badge → "Demo Data" · WO Planner renamed to WO Planning across all pages, headers, login screens, log views, form buttons, page titles, and system-status copy · Admin + Planning buttons color-consistent on workspace belt · MRO Demo header status buttons confirmed · System Status updated' },
  { date: 'Oct 1',  summary: 'Nightly compliance export live · 11 tables · midnight UTC · 90-day archive · email delivery · AS9100 Rev D Clause 7.5 + FAA Part 145 · Instructions tab updated · System Status card added' },
  { date: 'Sep 30', summary: 'Admin PinGate session bypass fixed · role default changed from "admin" to "" · stale sessionStorage no longer grants silent access · System Status now always requires fresh owner login' },
  { date: 'Sep 29', summary: 'Inventory workflow Stage 1–3 complete · Rec Inspection + Stockroom Movement reports live · G-Dash & Pulse-Dash qty bucket charts · aircraft_summary sync · BQ schema v7 (18 tables)' },
  { date: 'Sep 27', summary: 'SSR hydration flash eliminated · hydrated flag + CSS masking on passcode field · QR tab hidden on desktop' },
  { date: 'Sep 26', summary: 'Custom domain shoptrack360.com connected · tenant_domains table + white-label domain verification' },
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
      { item: 'Published commit',                     status: 'live',  note: '1879206 — Rev 1.4 "Clean House"' },
    ],
  },
  {
    icon: '📄',
    title: 'Pages & Routes',
    rows: [
      { item: '17+ pages total',                                    status: 'live' },
      { item: '/gdash — G-Dash overhead monitor',                   status: 'live',  note: 'All 7 panels, 60s poll · stacked bar qty buckets' },
      { item: '/metrics — Pulse-Dash',                              status: 'live',  note: '7 KPI panels + 4 inventory pills · DO NOT MODIFY' },
      { item: '/kpis-dash — KPIs Dashboard',                        status: 'live',  note: 'Demo Data badge · hardcoded snapshot · 3 tabs' },
      { item: '/planning — Product Planning',                       status: 'live',  note: '4 tabs: Aircraft / Tasks / WOs / Records' },
      { item: '/wo-template — WO Planning',                         status: 'live',  note: 'Renamed from WO Planner · 7-step workflow · button color matched to primary' },
      { item: '/mro-demo — MRO Demo Dashboard',                     status: 'live',  note: '4-tab dark dashboard · hardcoded CSV data · linked from Reports green button · header: Live Sheets / Synced / Read-Only status buttons' },
      { item: '/admin — Admin Panel',                               status: 'live',  note: '7 tabs · role + master key gated · System Status owner-only' },
      { item: '/tenant-admin — Super-Admin Portal',                 status: 'live' },
      { item: '/inventory — Rec Inspection (Stage 1)',              status: 'live',  note: 'receiving role · writes receiving_inspection + inventory_tracker' },
      { item: '/stockroom — Stockroom (Stage 2)',                   status: 'live',  note: 'stockroom + admin roles · Confirm / Move to Shop / Move to Staging' },
      { item: '/reports/rec-inspection — Rec Inspection Report',   status: 'live',  note: 'Read-only audit log · Stage 3' },
      { item: '/reports/stockroom-movement — Inventory Report',    status: 'live',  note: 'Period filters · S/N dropdown · search · CSV export · Stage 3' },
      { item: '/explore — Demo Landing Page',                       status: 'live',  note: 'Full-viewport video · 30-min demo session · cleanup on expiry' },
    ],
  },
  {
    icon: '🗄️',
    title: 'Database & BigQuery',
    rows: [
      { item: 'MySQL — Drizzle ORM',                                        status: 'live',  note: 'Source of truth · all data tenant-scoped' },
      { item: 'BigQuery mirror — 18 tables',                                status: 'live',  note: 'Schema v7 · 60s sync · watermarks in-memory' },
      { item: 'inventory_tracker — qty buckets',                            status: 'live',  note: 'qtyStockRoom / qtyShop / qtyStaging / qtyQuarantine' },
      { item: 'stockroom_movement log',                                     status: 'live',  note: 'tenantId · inventoryId · action · quantity · movedBy · dateTime' },
      { item: 'aircraft_summary sync — syncInventorySummary()',             status: 'live',  note: 'Fires after every inspect + stockroom move · SUMs all qty fields per S/N' },
      { item: 'Nightly compliance export — 11 tables',                      status: 'live',  note: 'Midnight UTC · CSV per table · /private/exports/{tenantId}/YYYY-MM-DD/ · 90-day retention' },
      { item: 'Compliance email delivery',                                  status: 'live',  note: 'Slot 1: COMPLIANCE_RECIPIENTS_1 (internal) · Slot 2: PLANNING_REPORT_EMAIL (client) · AS9100 Rev D Cl. 7.5 + FAA Part 145' },
      { item: 'GET /api/admin/nightly-export/status',                       status: 'live',  note: 'Returns last run date, manifest, archive count, next scheduled run' },
      { item: 'aircraft_summary.updated_at migration',                      status: 'fixed', note: 'db.execute(sql.raw()) + information_schema pre-check' },
      { item: 'Tenant middleware — fail-closed on DB error',                status: 'fixed', note: 'Was fail-open to tenant 1 · Now returns 503 · No cross-tenant leak' },
      { item: 'BQ watermarks in-memory only',                               status: 'pending', note: '🟡 Server restart triggers 30-day backfill — persist to DB when possible' },
      { item: 'inventory_tracker missing tenant_id column',                 status: 'pending', note: 'Currently scoped via aircraft S/N join · should be added' },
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
      { item: 'Pulse-Dash — 4 KPI inventory pills (fleet-wide totals)',     status: 'live',  note: 'Above chart · per-bucket fleet totals' },
      { item: 'Pulse-Dash — custom tooltip (all 4 buckets + Total row)',    status: 'live',  note: 'Wider bars (36px)' },
      { item: 'KPIs-Dash — Demo Data badge',                                status: 'fixed', note: 'Was "Hardcoded Snapshot" · renamed to "Demo Data" for client-facing clarity' },
      { item: 'MRO Demo — header status buttons',                           status: 'live',  note: 'Live Sheets (blue + pulse) · Synced (green) · Read-Only (muted) · ← Workspace back button' },
    ],
  },
  {
    icon: '🔄',
    title: 'Pending / Next Steps',
    rows: [
      { item: 'Finalize /explore headline & verbiage copy',                 status: 'pending', note: 'Awaiting final copy from user' },
      { item: 'Update ReportsSection Looker Studio button URLs',            status: 'pending', note: 'Waiting on Looker Studio report URLs from user' },
      { item: 'Build Looker Studio reports',                                status: 'parked',  note: 'Scheduled — needed for G-Dash + ReportsSection buttons' },
      { item: 'GCP account consolidation under admin@shoptracksoft.com',    status: 'pending' },
      { item: 'Migrate GCP service account to data@live-shoptrack.com',     status: 'pending' },
      { item: 'Persist BQ watermarks to DB (survive server restarts)',      status: 'pending', note: 'Currently in-memory only — restart triggers 30-day backfill' },
      { item: 'Add tenant_id column to inventory_tracker',                  status: 'pending', note: 'Currently scoped via aircraft S/N join' },
      { item: 'Immutable audit log (FAA/AS9100/ITAR compliance)',            status: 'pending', note: 'Nightly export covers records retention · immutable log spec still needed for tamper-evidence' },
      { item: 'resolveRevForSN → timesheet dropdowns + metrics',            status: 'pending' },
      { item: 'Bulk aircraft S/N import endpoint',                          status: 'pending' },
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
