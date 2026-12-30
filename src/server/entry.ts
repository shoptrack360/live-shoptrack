import express, { type Express, type NextFunction, type Request, type Response } from "express";
import { fileURLToPath } from "node:url";
import { dirname, extname, join } from "node:path";
import { readFileSync } from "node:fs";
import { seedOwnerIfEmpty } from "./db/seed-owner.js";
import { migratePasscodes } from "./auth/migrate-passcodes.js";
import { migrateCounterSeeds } from "./db/migrate-counter-seeds.js";
import { migrateRecNcrEnabled } from "./db/migrate-rec-ncr-enabled.js";
import { migrateReceiving } from "./db/migrate-receiving.js";
import { migrateStockroom } from "./db/migrate-stockroom.js";
import { migrateEmployeeTraining } from "./db/migrate-employee-training.js";
import { migrateWoSteps } from "./db/migrate-wo-steps.js";
import { migrateWoTemplates } from "./db/migrate-wo-templates.js";
import { migrateNcr } from "./db/migrate-ncr.js";
import { migrateAircraftDeliveryDate } from "./db/migrate-aircraft-delivery-date.js";
import { migrateAircraftQf2004Qf2005 } from "./db/migrate-aircraft-qf2004-qf2005.js";
import { migrateAircraftSummaryUpdatedAt } from "./db/migrate-aircraft-summary-updated-at.js";
import { migrateAircraftSummaryHours } from "./db/migrate-aircraft-summary-hours.js";
import { migrateTenants } from "./db/migrate-tenants.js";
import { migrateLockout } from "./db/migrate-lockout.js";
import { migrateAuditLog } from "./db/migrate-audit-log.js";
import { migrateSuperAdmin } from "./db/migrate-super-admin.js";
import { migrateTenantDomains } from "./db/migrate-tenant-domains.js";
import { migrateTasksPlannedProductivity } from "./db/migrations/add-tasks-planned-productivity.js";
import { migrateNcrHoursColumns } from "./db/migrations/add-ncr-hours-columns.js";
import { migrateTaskRevHistory } from "./db/migrate-task-rev-history.js";
import { migrateDatastream } from "./db/migrate-datastream.js";
import { migrateTenantsContact } from "./db/migrate-tenants-contact.js";
import { migrateQaTracker } from "./db/migrate-qa-tracker.js";
import { migrateSupportIssues } from "./db/migrate-support-issues.js";
import { migrateInventoryStages } from "./db/migrate-inventory-stages.js";
import { migrateQaPhoto } from "./db/migrate-qa-photo.js";
import { migrateInventorySummaryCols } from "./db/migrate-inventory-summary-cols.js";
import { migrateInventoryWoImported } from "./db/migrate-inventory-wo-imported.js"; // v2
import { migratePasskeys } from "./db/migrate-passkeys.js";
import { migrateTaskPlanningRevLevel } from "./db/migrate-task-planning-rev-level.js";
import { migrateNcrSequences } from "./db/migrate-ncr-sequences.js";
import { migrateWorkOrdersRevLevel } from "./db/migrate-work-orders-rev-level.js";
import { migrateWorkOrdersColumns } from "./db/migrate-work-orders-columns.js";
import { migrateBaselineSnapshots } from "./db/migrate-baseline-snapshots.js";
import { migrateKpiEvents } from "./db/migrate-kpi-events.js";
import { migrateProductStructures } from "./db/migrate-product-structures.js";
import { migrateProductLines } from "./db/migrate-product-lines.js";
import { migratePortalConfig } from "./db/migrate-portal-config.js";
import { migrateDeliveryWorkforce } from "./db/migrate-delivery-workforce.js";
import { migrateNcrOrigin } from "./db/migrate-ncr-origin.js";
import { migrateNcrPhotos } from "./db/migrate-ncr-photos.js";
import { migrateCoreTables } from "./db/migrate-core-tables.js";
import { migrateRecNcrPath } from "./db/migrate-rec-ncr-path.js";
import { migrateBqWatermarks } from "./db/migrate-bq-watermarks.js";
import { migrateAiEnabled } from "./db/migrate-ai-enabled.js";
import { startDeliveryReadinessCron } from "./api/portal/delivery-readiness/cron.js";

import { migratePerformanceIndexes } from "./db/migrate-performance-indexes.js";
import { migrateWoRevToTeamHours } from "./db/migrations/add-wo-rev-to-team-hours.js";
import { tenantMiddleware } from "./middleware/tenant.js";
import { authLimiter, apiLimiter, signVerifyLimiter } from "./middleware/rate-limit.js";
// requireSuperAdmin and datastreamAuth are applied inline in their respective route files

// <api-imports>
import admin__access__get from "./api/admin/access/GET";
import admin__access__post from "./api/admin/access/POST";
import admin__admin_auth__post from "./api/admin/admin-auth/POST";
import admin__aircraft__get from "./api/admin/aircraft/GET";
import admin__aircraft__post from "./api/admin/aircraft/POST";
import admin__aircraft__id__delete from "./api/admin/aircraft/[id]/DELETE";
import admin__aircraft__id__put from "./api/admin/aircraft/[id]/PUT";
import admin__aircraft_upsert_sn__post from "./api/admin/aircraft-upsert-sn/POST";
import admin__assign_product_structure__post from "./api/admin/assign-product-structure/POST";
import admin__assign_product_structure__count__get from "./api/admin/assign-product-structure/count/GET";
import admin__audit_log__get from "./api/admin/audit-log/GET";
import admin__backfill_task_status__post from "./api/admin/backfill-task-status/POST";
import admin__baseline_snapshot__get from "./api/admin/baseline-snapshot/GET";
import admin__baseline_snapshot__post from "./api/admin/baseline-snapshot/POST";
import admin__baseline_snapshot__id__get from "./api/admin/baseline-snapshot/[id]/GET";
import admin__bq_create_views__post from "./api/admin/bq-create-views/POST";
import admin__bq_sync_status__get from "./api/admin/bq-sync-status/GET";
import admin__clear_planning_data__post from "./api/admin/clear-planning-data/POST";
import admin__clear_table__post from "./api/admin/clear-table/POST";
import admin__compliance_report__post from "./api/admin/compliance-report/POST";
import admin__employee_training__get from "./api/admin/employee-training/GET";
import admin__employee_training__post from "./api/admin/employee-training/POST";
import admin__employee_training__id__put from "./api/admin/employee-training/[id]/PUT";
import admin__fix_stuck_sessions__post from "./api/admin/fix-stuck-sessions/POST";
import admin__full_data_reset__post from "./api/admin/full-data-reset/POST";
import admin__grant_test_access__post from "./api/admin/grant-test-access/POST";
import admin__kpi__performance_metrics__get from "./api/admin/kpi/performance-metrics/GET";
import admin__kpi__performance_metrics__post from "./api/admin/kpi/performance-metrics/POST";
import admin__kpi__safety_events__get from "./api/admin/kpi/safety-events/GET";
import admin__kpi__safety_events__post from "./api/admin/kpi/safety-events/POST";
import admin__kpi__safety_events__id__delete from "./api/admin/kpi/safety-events/[id]/DELETE";
import admin__kpi__workforce_events__get from "./api/admin/kpi/workforce-events/GET";
import admin__kpi__workforce_events__post from "./api/admin/kpi/workforce-events/POST";
import admin__kpi__workforce_events__id__delete from "./api/admin/kpi/workforce-events/[id]/DELETE";
import admin__migrate__rec_ncr_cols__post from "./api/admin/migrate/rec-ncr-cols/POST";
import admin__migrate__rescue_rncr__post from "./api/admin/migrate/rescue-rncr/POST";
import admin__migrate__wo_steps__post from "./api/admin/migrate/wo-steps/POST";
import admin__nightly_export__get_fb25 from "./api/admin/nightly-export/GET";
import admin__nightly_export__verify__post from "./api/admin/nightly-export/verify/POST";
import admin__owner_credentials__post from "./api/admin/owner-credentials/POST";
import admin__planner_auth__post from "./api/admin/planner-auth/POST";
import admin__planning_history__get from "./api/admin/planning-history/GET";
import admin__planning_report__post from "./api/admin/planning-report/POST";
import admin__portal_config__get from "./api/admin/portal-config/GET";
import admin__portal_config__put from "./api/admin/portal-config/PUT";
import admin__product_lines__get from "./api/admin/product-lines/GET";
import admin__product_lines__post from "./api/admin/product-lines/POST";
import admin__product_lines__reactivate_all__post from "./api/admin/product-lines/reactivate-all/POST";
import admin__product_lines__id__patch from "./api/admin/product-lines/[id]/PATCH";
import admin__project_export__post from "./api/admin/project-export/POST";
import admin__purge_today__post from "./api/admin/purge-today/POST";
import admin__records_archive__get from "./api/admin/records-archive/GET";
import admin__records_request__post from "./api/admin/records-request/POST";
import admin__report__post from "./api/admin/report/POST";
import admin__task_teams__get from "./api/admin/task-teams/GET";
import admin__tasks__get from "./api/admin/tasks/GET";
import admin__tasks__post from "./api/admin/tasks/POST";
import admin__tasks__rev_history__get from "./api/admin/tasks/rev-history/GET";
import admin__tasks__rev_history__post from "./api/admin/tasks/rev-history/POST";
import admin__tasks__id__delete from "./api/admin/tasks/[id]/DELETE";
import admin__tasks__id__put from "./api/admin/tasks/[id]/PUT";
import admin__tenant_settings__get from "./api/admin/tenant-settings/GET";
import admin__tenant_settings__put from "./api/admin/tenant-settings/PUT";
import admin__timesheet_rework_correct__patch from "./api/admin/timesheet-rework-correct/PATCH";
import admin__timesheet_rework_search__get from "./api/admin/timesheet-rework-search/GET";
import admin__tooling_certs__get from "./api/admin/tooling-certs/GET";
import admin__tooling_certs__post from "./api/admin/tooling-certs/POST";
import admin__tooling_certs__id__put from "./api/admin/tooling-certs/[id]/PUT";
import admin__users__get from "./api/admin/users/GET";
import admin__users__post from "./api/admin/users/POST";
import admin__users__id__delete from "./api/admin/users/[id]/DELETE";
import admin__users__id__put from "./api/admin/users/[id]/PUT";
import admin__work_orders__get from "./api/admin/work-orders/GET";
import admin__work_orders__post from "./api/admin/work-orders/POST";
import admin__work_orders__repair__get from "./api/admin/work-orders/repair/GET";
import admin__work_orders__id__delete from "./api/admin/work-orders/[id]/DELETE";
import admin__work_orders__id__put from "./api/admin/work-orders/[id]/PUT";
import contact__post from "./api/contact/POST";
import datastream__notify__post from "./api/datastream/notify/POST";
import diag__ncr_schema__get from "./api/diag/ncr-schema/GET";
import export__aircraft__get from "./api/export/aircraft/GET";
import export__inventory_tracker__get from "./api/export/inventory-tracker/GET";
import export__ncr_log__get from "./api/export/ncr-log/GET";
import export__ncr_workflow__get from "./api/export/ncr-workflow/GET";
import export__planning_history__get from "./api/export/planning-history/GET";
import export__qa_ncr_reports__get from "./api/export/qa-ncr-reports/GET";
import export__qa_task_approvals__get from "./api/export/qa-task-approvals/GET";
import export__rec_ncr_forms__get from "./api/export/rec-ncr-forms/GET";
import export__rec_ncr_log__get from "./api/export/rec-ncr-log/GET";
import export__receiving_inspection__get from "./api/export/receiving-inspection/GET";
import export__task_timesheets__get from "./api/export/task-timesheets/GET";
import export__tasks__get from "./api/export/tasks/GET";
import export__user_module_access__get from "./api/export/user-module-access/GET";
import export__users__get from "./api/export/users/GET";
import export__work_orders__get from "./api/export/work-orders/GET";
import feature_flags__get from "./api/feature-flags/GET";
import health__get from "./api/health/GET";
import helpdesk__reset_passcode__post from "./api/helpdesk/reset-passcode/POST";
import indirect_hours__get from "./api/indirect-hours/GET";
import indirect_hours__active__get from "./api/indirect-hours/active/GET";
import indirect_hours__categories__get from "./api/indirect-hours/categories/GET";
import indirect_hours__clock_in__post from "./api/indirect-hours/clock-in/POST";
import indirect_hours__clock_out__post from "./api/indirect-hours/clock-out/POST";
import inventory__get from "./api/inventory/GET";
import inventory__inspect__post from "./api/inventory/inspect/POST";
import inventory__id__move__patch from "./api/inventory/[id]/move/PATCH";
import inventory__id__part_number__patch from "./api/inventory/[id]/part-number/PATCH";
import metrics__summary__get from "./api/metrics/summary/GET";
import mro__summary__get from "./api/mro/summary/GET";
import ncr__auth__post from "./api/ncr/auth/POST";
import ncr__next_number__get from "./api/ncr/next-number/GET";
import ncr__print__get from "./api/ncr/print/GET";
import ncr__sign_verify__post from "./api/ncr/sign-verify/POST";
import ncr__upload_photo__post from "./api/ncr/upload-photo/POST";
import ncr__workflow__get from "./api/ncr/workflow/GET";
import ncr__workflow__post from "./api/ncr/workflow/POST";
import ncr__workflow__id__email__post from "./api/ncr/workflow/[id]/email/POST";
import ncr__workflow__id__sign__put from "./api/ncr/workflow/[id]/sign/PUT";
import ncr__workflow__id__supersede__post from "./api/ncr/workflow/[id]/supersede/POST";
import onboarding__check_slug__get from "./api/onboarding/check-slug/GET";
import onboarding__register__post from "./api/onboarding/register/POST";
import portal__aircraft_models__get from "./api/portal/aircraft-models/GET";
import portal__auth__post from "./api/portal/auth/POST";
import portal__logout__post from "./api/portal/logout/POST";
import portal__delivery_events__get from "./api/portal/delivery-events/GET";
import portal__delivery_readiness__get from "./api/portal/delivery-readiness/GET";
import portal__delivery_readiness__send_qa__post from "./api/portal/delivery-readiness/send-qa/POST";
import portal__kpis__get from "./api/portal/kpis/GET";
import portal__kpis__history__get from "./api/portal/kpis/history/GET";
import portal__kpis__performance__get from "./api/portal/kpis/performance/GET";
import portal__kpis__safety__get from "./api/portal/kpis/safety/GET";
import portal__kpis__workforce__get from "./api/portal/kpis/workforce/GET";
import portal__module_access__get from "./api/portal/module-access/GET";
import portal__passkey__auth_options__post from "./api/portal/passkey/auth-options/POST";
import portal__passkey__auth_verify__post from "./api/portal/passkey/auth-verify/POST";
import portal__passkey__check_exists__post from "./api/portal/passkey/check-exists/POST";
import portal__passkey__register_options__post from "./api/portal/passkey/register-options/POST";
import portal__passkey__register_verify__post from "./api/portal/passkey/register-verify/POST";
import portal__product_lines__get from "./api/portal/product-lines/GET";
import portal__qr_login__get from "./api/portal/qr-login/GET";
import portal__qr_token__post from "./api/portal/qr-token/POST";
import portal__visitor_status__get from "./api/portal/visitor-status/GET";
import qa__inp_log__get from "./api/qa/inp-log/GET";
import qa__inspect__post from "./api/qa/inspect/POST";
import qa__inspect__photo__post from "./api/qa/inspect/photo/POST";
import qa__pending_ncr__get from "./api/qa/pending-ncr/GET";
import qa__queue__get from "./api/qa/queue/GET";
import qa__search__get from "./api/qa/search/GET";
import qa__submit__patch from "./api/qa/submit/PATCH";
import receiving__log__get from "./api/receiving/log/GET";
import receiving__log__post from "./api/receiving/log/POST";
import receiving__po_lookup__get from "./api/receiving/po-lookup/GET";
import receiving__rncr__post from "./api/receiving/rncr/POST";
import reports__inventory__get from "./api/reports/inventory/GET";
import reports__ncr_dashboard__get from "./api/reports/ncr-dashboard/GET";
import reports__ncr_form__post from "./api/reports/ncr-form/POST";
import reports__ncr_log__get from "./api/reports/ncr-log/GET";
import reports__pir_book__post from "./api/reports/pir-book/POST";
import reports__qa_activities__get from "./api/reports/qa-activities/GET";
import reports__qa_ncr__get from "./api/reports/qa-ncr/GET";
import reports__qa_task_approvals__get from "./api/reports/qa-task-approvals/GET";
import reports__qa_wo__get from "./api/reports/qa-wo/GET";
import reports__rec_inspection__get from "./api/reports/rec-inspection/GET";
import reports__rec_ncr__get from "./api/reports/rec-ncr/GET";
import reports__receiving_inspection__get from "./api/reports/receiving-inspection/GET";
import reports__sn_list__get from "./api/reports/sn-list/GET";
import reports__stockroom_movement__get from "./api/reports/stockroom-movement/GET";
import reports__team_hours_rollup__get from "./api/reports/team-hours-rollup/GET";
import reports__team_task_status__get from "./api/reports/team-task-status/GET";
import reports__timesheet_dashboard__get from "./api/reports/timesheet-dashboard/GET";
import stockroom__adjust__post from "./api/stockroom/adjust/POST";
import stockroom__count__post from "./api/stockroom/count/POST";
import stockroom__inventory__get from "./api/stockroom/inventory/GET";
import stockroom__issue__post from "./api/stockroom/issue/POST";
import stockroom__move__post from "./api/stockroom/move/POST";
import stockroom__movements__get from "./api/stockroom/movements/GET";
import stockroom__receive__post from "./api/stockroom/receive/POST";
import support__issues__get from "./api/support/issues/GET";
import support__issues__post from "./api/support/issues/POST";
import support__issues__id__patch from "./api/support/issues/[id]/PATCH";
import tenant_admin__auth__post from "./api/tenant-admin/auth/POST";
import tenant_admin__tenants__get from "./api/tenant-admin/tenants/GET";
import tenant_admin__tenants__post from "./api/tenant-admin/tenants/POST";
import tenant_admin__tenants__id__put from "./api/tenant-admin/tenants/[id]/PUT";
import tenant__features__get from "./api/tenant/features/GET";
import ai__chat__post from "./api/ai/chat/POST";
import { requireAiEnabled } from "./middleware/ai-gate.js";
import tenant_admin__tenants__id__audit_log__get from "./api/tenant-admin/tenants/[id]/audit-log/GET";
import tenant_admin__tenants__id__domains__get from "./api/tenant-admin/tenants/[id]/domains/GET";
import tenant_admin__tenants__id__domains__post from "./api/tenant-admin/tenants/[id]/domains/POST";
import tenant_admin__tenants__id__domains__domainId__delete from "./api/tenant-admin/tenants/[id]/domains/[domainId]/DELETE";
import tenant_admin__tenants__id__domains__domainId__put from "./api/tenant-admin/tenants/[id]/domains/[domainId]/PUT";
import timesheet__get from "./api/timesheet/GET";
import timesheet__active__get from "./api/timesheet/active/GET";
import timesheet__clock_in__post from "./api/timesheet/clock-in/POST";
import timesheet__clock_out__post from "./api/timesheet/clock-out/POST";
import timesheet__dropdowns__get from "./api/timesheet/dropdowns/GET";
import timesheet__ncr_dropdowns__get from "./api/timesheet/ncr-dropdowns/GET";
import timesheet__pivot__get from "./api/timesheet/pivot/GET";
import timesheet__pivot_wo__get from "./api/timesheet/pivot-wo/GET";
import timesheet__resume__post from "./api/timesheet/resume/POST";
import timesheet__tech_log__get from "./api/timesheet/tech-log/GET";
import tooling__red_tagged__get from "./api/tooling/red-tagged/GET";
import training__employees__get from "./api/training/employees/GET";
import training__employees__name__get from "./api/training/employees/[name]/GET";
import training__log__get from "./api/training/log/GET";
import training__log__post from "./api/training/log/POST";
import training__qualified__get from "./api/training/qualified/GET";
import training__tasks__get from "./api/training/tasks/GET";
import training__tasks__taskNumber__get from "./api/training/tasks/[taskNumber]/GET";
import wo_template__get from "./api/wo-template/GET";
import wo_template__post from "./api/wo-template/POST";
import wo_template__next_number__get from "./api/wo-template/next-number/GET";
import wo_template__seed_tracker__post from "./api/wo-template/seed-tracker/POST";
import wo_template__steps__get from "./api/wo-template/steps/GET";
import wo_template__steps__patch from "./api/wo-template/steps/PATCH";
import wo_template__steps__post from "./api/wo-template/steps/POST";
import wo_template__id__release__patch from "./api/wo-template/[id]/release/PATCH";
import wo_template__id__sign__put from "./api/wo-template/[id]/sign/PUT";
import wo_template__id__tracker_data__get from "./api/wo-template/[id]/tracker-data/GET";
import wo_template__repeat__post from "./api/wo-template/repeat/POST";
import qa_tracker__wo_queue__get from "./api/qa-tracker/wo-queue/GET";
import mro__kpis__get from "./api/mro/kpis/GET";
import mro__work_orders__get from "./api/mro/work-orders/GET";
import mro__timesheets__get from "./api/mro/timesheets/GET";
import mro__steps__get from "./api/mro/steps/GET";
import wo_library__get from "./api/wo-library/GET";
import wo_library__id__get from "./api/wo-library/[id]/GET";
import wo_tracker__get from "./api/wo-tracker/GET";
import wo_tracker__active__get from "./api/wo-tracker/active/GET";
import wo_tracker__dropdowns__get from "./api/wo-tracker/dropdowns/GET";
import wo_tracker__fix_hours__post from "./api/wo-tracker/fix-hours/POST";
import wo_tracker__pivot__get from "./api/wo-tracker/pivot/GET";
import wo_tracker__start__post from "./api/wo-tracker/start/POST";
import wo_tracker__stop__post from "./api/wo-tracker/stop/POST";
import wo_tracker__wo_steps__get from "./api/wo-tracker/wo-steps/GET";
// </api-imports>
import { seoRoutes } from "../lib/seo-routes";
import {
	loadAdSenseRuntimeConfig,
	resolveAdSenseTextFile,
	type AdSenseRuntimeConfig,
} from "./adsense-manifest";
import { loadIndexNowKey } from "./indexnow-key";
import { isSystemHost } from "./seo-host";
import { llmsTxtHandler } from "./llms-txt";
import {
	requestIdMiddleware,
	helmetMiddleware,
	corsMiddleware,
	permissionsPolicyMiddleware,
} from "./middleware/security.js";

export interface SsrRenderResult {
	html: string;
	head: string;
	status: number;
	redirect?: string;
}

export function registerAdSenseTextRoutes(app: Express, config: AdSenseRuntimeConfig): void {
	app.get("/ads.txt", (_req, res) => {
		const content = resolveAdSenseTextFile(config, "adsTxt");
		if (content === null) {
			res
				.status(404)
				.type("text/plain")
				.set("Cache-Control", "no-cache")
				.send("Not found\n");
			return;
		}
		res.type("text/plain").set("Cache-Control", "no-cache").send(content);
	});

	app.get("/app-ads.txt", (_req, res) => {
		const content = resolveAdSenseTextFile(config, "appAdsTxt");
		if (content === null) {
			res
				.status(404)
				.type("text/plain")
				.set("Cache-Control", "no-cache")
				.send("Not found\n");
			return;
		}
		res.type("text/plain").set("Cache-Control", "no-cache").send(content);
	});
}

export function renderSsrDocument(
	template: string,
	result: Pick<SsrRenderResult, "head" | "html">,
	adSenseConfig: Pick<AdSenseRuntimeConfig, "scriptHtml">,
): string {
	const head = [result.head, adSenseConfig.scriptHtml].filter(Boolean).join("\n");
	return template
		.replace("<!--app-head-->", () => head)
		.replace("<!--app-html-->", () => result.html);
}

function normalizeCommerceApiBaseUrlEnv() {
	if (process.env.GODADDY_API_BASE_URL) return;
	const hostOnly = process.env.VITE_GODADDY_API_HOST;
	if (!hostOnly) return;
	const normalizedHost = hostOnly.replace(/^https?:\/\//, "").trim();
	if (!normalizedHost) return;
	process.env.GODADDY_API_BASE_URL = `https://${normalizedHost}`;
}

normalizeCommerceApiBaseUrlEnv();

const app = express();

// Honour x-forwarded-* from the load balancer so req.protocol/req.hostname
// reflect the public-facing values. Express-maintained parsing respects the
// existing trust-proxy config; direct header reads would let a client spoof
// the sitemap origin in robots.txt.
app.set("trust proxy", 1);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ── Security middleware ───────────────────────────────────────────────────────
app.use(requestIdMiddleware);
app.use(helmetMiddleware);
app.use(corsMiddleware);
app.use(permissionsPolicyMiddleware);

// Tenant resolution — runs on all /api/* routes before any handler
app.use('/api', tenantMiddleware);

// Rate limiting — auth endpoints get strict limiter; all other API routes get general limiter
app.use('/api/portal/auth', authLimiter);
app.use('/api/ncr/auth', authLimiter);
app.use('/api/ncr/sign-verify', signVerifyLimiter);
app.use('/api/admin/admin-auth', authLimiter);
app.use('/api/admin/planner-auth', authLimiter);
app.use('/api/tenant-admin/auth', authLimiter);
app.use('/api', apiLimiter);

// Health check — must respond instantly for Cloud Run startup probe
app.get('/healthz', (_req, res) => { res.status(200).json({ ok: true }); });



// <api-registrations>
app.get("/api/admin/access", admin__access__get);
app.post("/api/admin/access", admin__access__post);
app.post("/api/admin/admin-auth", admin__admin_auth__post);
app.get("/api/admin/aircraft", admin__aircraft__get);
app.post("/api/admin/aircraft", admin__aircraft__post);
app.delete("/api/admin/aircraft/:id", admin__aircraft__id__delete);
app.put("/api/admin/aircraft/:id", admin__aircraft__id__put);
app.post("/api/admin/aircraft-upsert-sn", admin__aircraft_upsert_sn__post);
app.post("/api/admin/assign-product-structure", admin__assign_product_structure__post);
app.get("/api/admin/assign-product-structure/count", admin__assign_product_structure__count__get);
app.get("/api/admin/audit-log", admin__audit_log__get);
app.post("/api/admin/backfill-task-status", admin__backfill_task_status__post);
app.get("/api/admin/baseline-snapshot", admin__baseline_snapshot__get);
app.post("/api/admin/baseline-snapshot", admin__baseline_snapshot__post);
app.get("/api/admin/baseline-snapshot/:id", admin__baseline_snapshot__id__get);
app.post("/api/admin/bq-create-views", admin__bq_create_views__post);
app.get("/api/admin/bq-sync-status", admin__bq_sync_status__get);
app.post("/api/admin/clear-planning-data", admin__clear_planning_data__post);
app.post("/api/admin/clear-table", admin__clear_table__post);
app.post("/api/admin/compliance-report", admin__compliance_report__post);
app.get("/api/admin/employee-training", admin__employee_training__get);
app.post("/api/admin/employee-training", admin__employee_training__post);
app.put("/api/admin/employee-training/:id", admin__employee_training__id__put);
app.post("/api/admin/fix-stuck-sessions", admin__fix_stuck_sessions__post);
app.post("/api/admin/full-data-reset", admin__full_data_reset__post);
app.post("/api/admin/grant-test-access", admin__grant_test_access__post);
app.get("/api/admin/kpi/performance-metrics", admin__kpi__performance_metrics__get);
app.post("/api/admin/kpi/performance-metrics", admin__kpi__performance_metrics__post);
app.get("/api/admin/kpi/safety-events", admin__kpi__safety_events__get);
app.post("/api/admin/kpi/safety-events", admin__kpi__safety_events__post);
app.delete("/api/admin/kpi/safety-events/:id", admin__kpi__safety_events__id__delete);
app.get("/api/admin/kpi/workforce-events", admin__kpi__workforce_events__get);
app.post("/api/admin/kpi/workforce-events", admin__kpi__workforce_events__post);
app.delete("/api/admin/kpi/workforce-events/:id", admin__kpi__workforce_events__id__delete);
app.post("/api/admin/migrate/rec-ncr-cols", admin__migrate__rec_ncr_cols__post);
app.post("/api/admin/migrate/rescue-rncr", admin__migrate__rescue_rncr__post);
app.post("/api/admin/migrate/wo-steps", admin__migrate__wo_steps__post);
app.get("/api/admin/nightly-export", admin__nightly_export__get_fb25);
app.post("/api/admin/nightly-export/verify", admin__nightly_export__verify__post);
app.post("/api/admin/owner-credentials", admin__owner_credentials__post);
app.post("/api/admin/planner-auth", admin__planner_auth__post);
app.get("/api/admin/planning-history", admin__planning_history__get);
app.post("/api/admin/planning-report", admin__planning_report__post);
app.get("/api/admin/portal-config", admin__portal_config__get);
app.put("/api/admin/portal-config", admin__portal_config__put);
app.get("/api/admin/product-lines", admin__product_lines__get);
app.post("/api/admin/product-lines", admin__product_lines__post);
app.post("/api/admin/product-lines/reactivate-all", admin__product_lines__reactivate_all__post);
app.patch("/api/admin/product-lines/:id", admin__product_lines__id__patch);
app.post("/api/admin/project-export", admin__project_export__post);
app.post("/api/admin/purge-today", admin__purge_today__post);
app.get("/api/admin/records-archive", admin__records_archive__get);
app.post("/api/admin/records-request", admin__records_request__post);
app.post("/api/admin/report", admin__report__post);
app.get("/api/admin/task-teams", admin__task_teams__get);
app.get("/api/admin/tasks", admin__tasks__get);
app.post("/api/admin/tasks", admin__tasks__post);
app.get("/api/admin/tasks/rev-history", admin__tasks__rev_history__get);
app.post("/api/admin/tasks/rev-history", admin__tasks__rev_history__post);
app.delete("/api/admin/tasks/:id", admin__tasks__id__delete);
app.put("/api/admin/tasks/:id", admin__tasks__id__put);
app.get("/api/admin/tenant-settings", admin__tenant_settings__get);
app.put("/api/admin/tenant-settings", admin__tenant_settings__put);
app.patch("/api/admin/timesheet-rework-correct", admin__timesheet_rework_correct__patch);
app.get("/api/admin/timesheet-rework-search", admin__timesheet_rework_search__get);
app.get("/api/admin/tooling-certs", admin__tooling_certs__get);
app.post("/api/admin/tooling-certs", admin__tooling_certs__post);
app.put("/api/admin/tooling-certs/:id", admin__tooling_certs__id__put);
app.get("/api/admin/users", admin__users__get);
app.post("/api/admin/users", admin__users__post);
app.delete("/api/admin/users/:id", admin__users__id__delete);
app.put("/api/admin/users/:id", admin__users__id__put);
app.get("/api/admin/work-orders", admin__work_orders__get);
app.post("/api/admin/work-orders", admin__work_orders__post);
app.get("/api/admin/work-orders/repair", admin__work_orders__repair__get);
app.delete("/api/admin/work-orders/:id", admin__work_orders__id__delete);
app.put("/api/admin/work-orders/:id", admin__work_orders__id__put);
app.post("/api/contact", contact__post);
app.post("/api/datastream/notify", datastream__notify__post);
app.get("/api/diag/ncr-schema", diag__ncr_schema__get);
app.get("/api/export/aircraft", export__aircraft__get);
app.get("/api/export/inventory-tracker", export__inventory_tracker__get);
app.get("/api/export/ncr-log", export__ncr_log__get);
app.get("/api/export/ncr-workflow", export__ncr_workflow__get);
app.get("/api/export/planning-history", export__planning_history__get);
app.get("/api/export/qa-ncr-reports", export__qa_ncr_reports__get);
app.get("/api/export/qa-task-approvals", export__qa_task_approvals__get);
app.get("/api/export/rec-ncr-forms", export__rec_ncr_forms__get);
app.get("/api/export/rec-ncr-log", export__rec_ncr_log__get);
app.get("/api/export/receiving-inspection", export__receiving_inspection__get);
app.get("/api/export/task-timesheets", export__task_timesheets__get);
app.get("/api/export/tasks", export__tasks__get);
app.get("/api/export/user-module-access", export__user_module_access__get);
app.get("/api/export/users", export__users__get);
app.get("/api/export/work-orders", export__work_orders__get);
app.get("/api/feature-flags", feature_flags__get);
app.get("/api/health", health__get);
app.post("/api/helpdesk/reset-passcode", helpdesk__reset_passcode__post);
app.get("/api/indirect-hours", indirect_hours__get);
app.get("/api/indirect-hours/active", indirect_hours__active__get);
app.get("/api/indirect-hours/categories", indirect_hours__categories__get);
app.post("/api/indirect-hours/clock-in", indirect_hours__clock_in__post);
app.post("/api/indirect-hours/clock-out", indirect_hours__clock_out__post);
app.get("/api/inventory", inventory__get);
app.post("/api/inventory/inspect", inventory__inspect__post);
app.patch("/api/inventory/:id/move", inventory__id__move__patch);
app.patch("/api/inventory/:id/part-number", inventory__id__part_number__patch);
app.get("/api/metrics/summary", metrics__summary__get);
app.get("/api/mro/summary", mro__summary__get);
app.post("/api/ncr/auth", ncr__auth__post);
app.get("/api/ncr/next-number", ncr__next_number__get);
app.get("/api/ncr/print", ncr__print__get);
app.post("/api/ncr/sign-verify", ncr__sign_verify__post);
app.post("/api/ncr/upload-photo", ncr__upload_photo__post);
app.get("/api/ncr/workflow", ncr__workflow__get);
app.post("/api/ncr/workflow", ncr__workflow__post);
app.post("/api/ncr/workflow/:id/email", ncr__workflow__id__email__post);
app.put("/api/ncr/workflow/:id/sign", ncr__workflow__id__sign__put);
app.post("/api/ncr/workflow/:id/supersede", ncr__workflow__id__supersede__post);
app.get("/api/onboarding/check-slug", onboarding__check_slug__get);
app.post("/api/onboarding/register", onboarding__register__post);
app.get("/api/portal/aircraft-models", portal__aircraft_models__get);
app.post("/api/portal/auth", portal__auth__post);
app.post("/api/portal/logout", portal__logout__post);
app.get("/api/portal/delivery-events", portal__delivery_events__get);
app.get("/api/portal/delivery-readiness", portal__delivery_readiness__get);
app.post("/api/portal/delivery-readiness/send-qa", portal__delivery_readiness__send_qa__post);
app.get("/api/portal/kpis", portal__kpis__get);
app.get("/api/portal/kpis/history", portal__kpis__history__get);
app.get("/api/portal/kpis/performance", portal__kpis__performance__get);
app.get("/api/portal/kpis/safety", portal__kpis__safety__get);
app.get("/api/portal/kpis/workforce", portal__kpis__workforce__get);
app.get("/api/portal/module-access", portal__module_access__get);
app.post("/api/portal/passkey/auth-options", portal__passkey__auth_options__post);
app.post("/api/portal/passkey/auth-verify", portal__passkey__auth_verify__post);
app.post("/api/portal/passkey/check-exists", portal__passkey__check_exists__post);
app.post("/api/portal/passkey/register-options", portal__passkey__register_options__post);
app.post("/api/portal/passkey/register-verify", portal__passkey__register_verify__post);
app.get("/api/portal/product-lines", portal__product_lines__get);
app.get("/api/portal/qr-login", portal__qr_login__get);
app.post("/api/portal/qr-token", portal__qr_token__post);
app.get("/api/portal/visitor-status", portal__visitor_status__get);
app.get("/api/qa/inp-log", qa__inp_log__get);
app.post("/api/qa/inspect", qa__inspect__post);
app.post("/api/qa/inspect/photo", qa__inspect__photo__post);
app.get("/api/qa/pending-ncr", qa__pending_ncr__get);
app.get("/api/qa/queue", qa__queue__get);
app.get("/api/qa/search", qa__search__get);
app.patch("/api/qa/submit", qa__submit__patch);
app.get("/api/receiving/log", receiving__log__get);
app.post("/api/receiving/log", receiving__log__post);
app.get("/api/receiving/po-lookup", receiving__po_lookup__get);
app.post("/api/receiving/rncr", receiving__rncr__post);
app.get("/api/reports/inventory", reports__inventory__get);
app.get("/api/reports/ncr-dashboard", reports__ncr_dashboard__get);
app.post("/api/reports/ncr-form", reports__ncr_form__post);
app.get("/api/reports/ncr-log", reports__ncr_log__get);
app.post("/api/reports/pir-book", reports__pir_book__post);
app.get("/api/reports/qa-activities", reports__qa_activities__get);
app.get("/api/reports/qa-ncr", reports__qa_ncr__get);
app.get("/api/reports/qa-task-approvals", reports__qa_task_approvals__get);
app.get("/api/reports/qa-wo", reports__qa_wo__get);
app.get("/api/reports/rec-inspection", reports__rec_inspection__get);
app.get("/api/reports/rec-ncr", reports__rec_ncr__get);
app.get("/api/reports/receiving-inspection", reports__receiving_inspection__get);
app.get("/api/reports/sn-list", reports__sn_list__get);
app.get("/api/reports/stockroom-movement", reports__stockroom_movement__get);
app.get("/api/reports/team-hours-rollup", reports__team_hours_rollup__get);
app.get("/api/reports/team-task-status", reports__team_task_status__get);
app.get("/api/reports/timesheet-dashboard", reports__timesheet_dashboard__get);
app.post("/api/stockroom/adjust", stockroom__adjust__post);
app.post("/api/stockroom/count", stockroom__count__post);
app.get("/api/stockroom/inventory", stockroom__inventory__get);
app.post("/api/stockroom/issue", stockroom__issue__post);
app.post("/api/stockroom/move", stockroom__move__post);
app.get("/api/stockroom/movements", stockroom__movements__get);
app.post("/api/stockroom/receive", stockroom__receive__post);
app.get("/api/support/issues", support__issues__get);
app.post("/api/support/issues", support__issues__post);
app.patch("/api/support/issues/:id", support__issues__id__patch);
app.post("/api/tenant-admin/auth", tenant_admin__auth__post);
app.get("/api/tenant-admin/tenants", tenant_admin__tenants__get);
app.post("/api/tenant-admin/tenants", tenant_admin__tenants__post);
app.put("/api/tenant-admin/tenants/:id", tenant_admin__tenants__id__put);
app.get("/api/tenant-admin/tenants/:id/audit-log", tenant_admin__tenants__id__audit_log__get);
app.get("/api/tenant-admin/tenants/:id/domains", tenant_admin__tenants__id__domains__get);
app.post("/api/tenant-admin/tenants/:id/domains", tenant_admin__tenants__id__domains__post);
app.delete("/api/tenant-admin/tenants/:id/domains/:domainId", tenant_admin__tenants__id__domains__domainId__delete);
app.put("/api/tenant-admin/tenants/:id/domains/:domainId", tenant_admin__tenants__id__domains__domainId__put);
app.get("/api/tenant/features", tenant__features__get);
app.post("/api/ai/chat", requireAiEnabled, ai__chat__post);
app.get("/api/timesheet", timesheet__get);
app.get("/api/timesheet/active", timesheet__active__get);
app.post("/api/timesheet/clock-in", timesheet__clock_in__post);
app.post("/api/timesheet/clock-out", timesheet__clock_out__post);
app.get("/api/timesheet/dropdowns", timesheet__dropdowns__get);
app.get("/api/timesheet/ncr-dropdowns", timesheet__ncr_dropdowns__get);
app.get("/api/timesheet/pivot", timesheet__pivot__get);
app.get("/api/timesheet/pivot-wo", timesheet__pivot_wo__get);
app.post("/api/timesheet/resume", timesheet__resume__post);
app.get("/api/timesheet/tech-log", timesheet__tech_log__get);
app.get("/api/tooling/red-tagged", tooling__red_tagged__get);
app.get("/api/training/employees", training__employees__get);
app.get("/api/training/employees/:name", training__employees__name__get);
app.get("/api/training/log", training__log__get);
app.post("/api/training/log", training__log__post);
app.get("/api/training/qualified", training__qualified__get);
app.get("/api/training/tasks", training__tasks__get);
app.get("/api/training/tasks/:taskNumber", training__tasks__taskNumber__get);
app.get("/api/wo-template", wo_template__get);
app.post("/api/wo-template", wo_template__post);
app.get("/api/wo-template/next-number", wo_template__next_number__get);
app.post("/api/wo-template/seed-tracker", wo_template__seed_tracker__post);
app.get("/api/wo-template/steps", wo_template__steps__get);
app.patch("/api/wo-template/steps", wo_template__steps__patch);
app.post("/api/wo-template/steps", wo_template__steps__post);
app.patch("/api/wo-template/:id/release", wo_template__id__release__patch);
app.put("/api/wo-template/:id/sign", wo_template__id__sign__put);
app.get("/api/wo-template/:id/tracker-data", wo_template__id__tracker_data__get);
app.post("/api/wo-template/repeat/:id", wo_template__repeat__post);
app.get("/api/qa-tracker/wo-queue", qa_tracker__wo_queue__get);
app.get("/api/mro/kpis", mro__kpis__get);
app.get("/api/mro/work-orders", mro__work_orders__get);
app.get("/api/mro/timesheets", mro__timesheets__get);
app.get("/api/mro/steps", mro__steps__get);
app.get("/api/wo-library", wo_library__get);
app.get("/api/wo-library/:id", wo_library__id__get);
app.get("/api/wo-tracker", wo_tracker__get);
app.get("/api/wo-tracker/active", wo_tracker__active__get);
app.get("/api/wo-tracker/dropdowns", wo_tracker__dropdowns__get);
app.post("/api/wo-tracker/fix-hours", wo_tracker__fix_hours__post);
app.get("/api/wo-tracker/pivot", wo_tracker__pivot__get);
app.post("/api/wo-tracker/start", wo_tracker__start__post);
app.post("/api/wo-tracker/stop", wo_tracker__stop__post);
app.get("/api/wo-tracker/wo-steps", wo_tracker__wo_steps__get);
// </api-registrations>

// Seed a default admin account if the users table is empty (fresh deployment)
seedOwnerIfEmpty();
// ── Wave 1: Core tables — deferred 1s so server listens first (Cloud Run health check) ──
const W1 = 1000;
setTimeout(() => void migrateCoreTables().catch((e: unknown) => console.warn('[entry] migrateCoreTables skipped:', String(e))),     W1 + 0);
setTimeout(() => void migrateTenants().catch((e: unknown) => console.warn('[entry] migrateTenants skipped:', String(e))),           W1 + 200);
setTimeout(() => void migrateTenantDomains().catch((e: unknown) => console.warn('[entry] migrateTenantDomains skipped:', String(e))), W1 + 400);
setTimeout(() => void migrateLockout().catch((e: unknown) => console.warn('[entry] migrateLockout skipped:', String(e))),           W1 + 600);
setTimeout(() => void migrateSuperAdmin().catch((e: unknown) => console.warn('[entry] migrateSuperAdmin skipped:', String(e))),     W1 + 800);
setTimeout(() => void migratePasscodes().catch((e: unknown) => console.warn('[entry] migratePasscodes skipped:', String(e))),       W1 + 1000);
setTimeout(() => void migrateAuditLog().catch((e: unknown) => console.warn('[entry] migrateAuditLog skipped:', String(e))),         W1 + 1200);

// ── Wave 2: Secondary tables — staggered to avoid DB connection exhaustion ──
// Each is wrapped so an uncaught error in one cannot crash the process.
const W2 = 5000;
setTimeout(() => void migrateNcr().catch((e: unknown) => console.warn('[entry] migrateNcr skipped:', String(e))),                         W2 + 0);
setTimeout(() => void migrateReceiving().catch((e: unknown) => console.warn('[entry] migrateReceiving skipped:', String(e))),               W2 + 300);
setTimeout(() => void migrateStockroom().catch((e: unknown) => console.warn('[entry] migrateStockroom skipped:', String(e))),               W2 + 600);
setTimeout(() => void migrateWoTemplates().catch((e: unknown) => console.warn('[entry] migrateWoTemplates skipped:', String(e))),           W2 + 900);
setTimeout(() => void migrateWoSteps().catch((e: unknown) => console.warn('[entry] migrateWoSteps skipped:', String(e))),                   W2 + 1200);
setTimeout(() => void migrateQaTracker().catch((e: unknown) => console.warn('[entry] migrateQaTracker skipped:', String(e))),               W2 + 1500);
setTimeout(() => void migrateEmployeeTraining().catch((e: unknown) => console.warn('[entry] migrateEmployeeTraining skipped:', String(e))), W2 + 1800);
setTimeout(() => void migrateNcrSequences().catch((e: unknown) => console.warn('[entry] migrateNcrSequences skipped:', String(e))),         W2 + 2100);
setTimeout(() => void migrateNcrHoursColumns().catch((e: unknown) => console.warn('[entry] migrateNcrHoursColumns skipped:', String(e))),   W2 + 2400);
setTimeout(() => void migrateNcrOrigin().catch((e: unknown) => console.warn('[entry] migrateNcrOrigin skipped:', String(e))),               W2 + 2700);
setTimeout(() => void migrateRecNcrEnabled().catch((e: unknown) => console.warn('[entry] migrateRecNcrEnabled skipped:', String(e))),       W2 + 3000);
setTimeout(() => void migrateRecNcrPath().catch((e: unknown) => console.warn('[entry] migrateRecNcrPath skipped:', String(e))),             W2 + 3300);

// ── Wave 3: Column additions — staggered further ──
const W3 = 12000;
setTimeout(() => void migrateAircraftDeliveryDate().catch((e: unknown) => console.warn('[entry] migrateAircraftDeliveryDate skipped:', String(e))),         W3 + 0);
setTimeout(() => void migrateAircraftSummaryUpdatedAt().catch((e: unknown) => console.warn('[entry] migrateAircraftSummaryUpdatedAt skipped:', String(e))), W3 + 300);
setTimeout(() => void migrateAircraftSummaryHours().catch((e: unknown) => console.warn('[entry] migrateAircraftSummaryHours skipped:', String(e))),         W3 + 600);
setTimeout(() => void migrateTasksPlannedProductivity().catch((e: unknown) => console.warn('[entry] migrateTasksPlannedProductivity skipped:', String(e))), W3 + 900);
setTimeout(() => void migrateTaskRevHistory().catch((e: unknown) => console.warn('[entry] migrateTaskRevHistory skipped:', String(e))),                     W3 + 1200);
setTimeout(() => void migrateDatastream().catch((e: unknown) => console.warn('[entry] migrateDatastream skipped:', String(e))),                             W3 + 1500);
setTimeout(() => void migrateTenantsContact().catch((e: unknown) => console.warn('[entry] migrateTenantsContact skipped:', String(e))),                     W3 + 1800);
setTimeout(() => void migrateSupportIssues().catch((e: unknown) => console.warn('[entry] migrateSupportIssues skipped:', String(e))),                       W3 + 2100);
setTimeout(() => void migrateInventoryStages().catch((e: unknown) => console.warn('[entry] migrateInventoryStages skipped:', String(e))),                   W3 + 5400);
setTimeout(() => void migrateInventorySummaryCols().catch((e: unknown) => console.warn('[entry] migrateInventorySummaryCols skipped:', String(e))),         W3 + 2700);
setTimeout(() => void migrateInventoryWoImported().catch((e: unknown) => console.warn('[entry] migrateInventoryWoImported skipped:', String(e))),           W3 + 3000);
setTimeout(() => void migrateQaPhoto().catch((e: unknown) => console.warn('[entry] migrateQaPhoto skipped:', String(e))),                                   W3 + 3300);
setTimeout(() => void migratePasskeys().catch((e: unknown) => console.warn('[entry] migratePasskeys skipped:', String(e))),                                 W3 + 3600);
setTimeout(() => void migrateTaskPlanningRevLevel().catch((e: unknown) => console.warn('[entry] migrateTaskPlanningRevLevel skipped:', String(e))),         W3 + 3900);
setTimeout(() => void migrateWorkOrdersRevLevel().catch((e: unknown) => console.warn('[entry] migrateWorkOrdersRevLevel skipped:', String(e))),             W3 + 4200);
setTimeout(() => void migrateCounterSeeds().catch((e: unknown) => console.warn('[entry] migrateCounterSeeds skipped:', String(e))),                         W3 + 4500);
setTimeout(() => void migrateBqWatermarks().catch((e: unknown) => console.warn('[entry] migrateBqWatermarks skipped:', String(e))),                         W3 + 4800);
setTimeout(() => void migrateNcrPhotos().catch((e: unknown) => console.warn('[entry] migrateNcrPhotos skipped:', String(e))),                               W3 + 5100);
setTimeout(() => void migrateAircraftQf2004Qf2005().catch((e: unknown) => console.warn('[entry] migrateAircraftQf2004Qf2005 skipped:', String(e))),               W3 + 5700);

// ── Wave 4: Raw-connection migrations — run last ──
const W4 = 25000;
setTimeout(() => void migrateBaselineSnapshots().catch((e: unknown) => console.warn('[entry] migrateBaselineSnapshots skipped:', String(e))),   W4 + 0);
setTimeout(() => void migrateKpiEvents().catch((e: unknown) => console.warn('[entry] migrateKpiEvents skipped:', String(e))),                   W4 + 1000);
setTimeout(() => void migrateProductStructures().catch((e: unknown) => console.warn('[entry] migrateProductStructures skipped:', String(e))),   W4 + 2000);
setTimeout(() => void migrateWoRevToTeamHours().catch((e: unknown) => console.warn('[entry] migrateWoRevToTeamHours skipped:', String(e))),     W4 + 3000);
setTimeout(() => void migrateWorkOrdersColumns().catch((e: unknown) => console.warn('[entry] migrateWorkOrdersColumns skipped:', String(e))),   W4 + 4000);
setTimeout(() => void migrateProductLines().catch((e: unknown) => console.warn('[entry] migrateProductLines skipped:', String(e))),             W4 + 5000);
setTimeout(() => void migratePortalConfig().catch((e: unknown) => console.warn('[entry] migratePortalConfig skipped:', String(e))),             W4 + 6000);
setTimeout(() => void migrateDeliveryWorkforce().catch((e: unknown) => console.warn('[entry] migrateDeliveryWorkforce skipped:', String(e))),   W4 + 7000);
setTimeout(() => void migratePerformanceIndexes().catch((e: unknown) => console.warn('[entry] migratePerformanceIndexes skipped:', String(e))), W4 + 8000);
setTimeout(() => void migrateAiEnabled().catch((e: unknown) => console.warn('[entry] migrateAiEnabled skipped:', String(e))),           W4 + 9000);

// ── Schedulers ────────────────────────────────────────────────────────────────
import { startDailyReportScheduler } from "./api/admin/planning-report/scheduler";
import { startBqSyncScheduler } from "./bigquery-sync/scheduler";
import { startNightlyExportScheduler } from "./api/admin/nightly-export/scheduler";
import admin__registry__inventory__get from "./api/admin/registry/inventory-GET.js";
import admin__registry__inventory__delete from "./api/admin/registry/inventory-DELETE.js";
import admin__registry__task_planning__get from "./api/admin/registry/task-planning-GET.js";
import admin__registry__task_planning__patch from "./api/admin/registry/task-planning-PATCH.js";
import admin__registry__task_planning__delete from "./api/admin/registry/task-planning-DELETE.js";
import admin__registry__task_planning__by_sn__delete from "./api/admin/registry/task-planning-by-sn-DELETE.js";
import planning__ps__get from "./api/planning/product-structure-GET.js";
import planning__ps__post from "./api/planning/product-structure-POST.js";
import planning__ps__delete from "./api/planning/product-structure-DELETE.js";
import planning__ps__baseline from "./api/planning/product-structure-baseline-POST.js";
import planning__ps__rev_update from "./api/planning/product-structure-rev-update-POST.js";
import planning__ps_records__get from "./api/planning/ps-records-GET.js";
import admin__registry__tasks__get from "./api/admin/registry/tasks-GET.js";
import admin__registry__tasks__delete from "./api/admin/registry/tasks-DELETE.js";
import admin__import__aircraft__post from "./api/admin/import/aircraft-POST.js";
import admin__import__tasks__post from "./api/admin/import/tasks-POST.js";
import admin__import__users__post from "./api/admin/import/users-POST.js";
import admin__import__inventory__post from "./api/admin/import/inventory-POST.js";
import admin__import__task_planning__post from "./api/admin/import/task-planning-POST.js";
import admin__task_planning__task_numbers__get from "./api/admin/task-planning/task-numbers-GET.js";
import admin__import__task_planning_template__get from "./api/admin/import/task-planning-template-GET.js";
import admin__client_intake__send__post from "./api/admin/client-intake/send-POST.js";
import admin__import__team_hours__post from "./api/admin/import/team-hours-POST.js";
import admin__import__wo_rev__post from "./api/admin/import/wo-rev-POST.js";
import admin__import__wo_rev_template__get from "./api/admin/import/wo-rev-template-GET.js";
import admin__import__tooling_certs__post from "./api/admin/import/tooling-certs-POST.js";
import admin__import__employee_training__post from "./api/admin/import/employee-training-POST.js";
import admin__employee_training__bulk__post from "./api/admin/employee-training/bulk-POST.js";
import admin__employee_training__next_id__get from "./api/admin/employee-training/next-id-GET.js";
import admin__import__delivery_dates__post from "./api/admin/import/delivery-dates-POST.js";
import admin__import__workforce_baseline__post from "./api/admin/import/workforce-baseline-POST.js";
import admin__import__safety_baseline__post from "./api/admin/import/safety-baseline-POST.js";
import admin__registry__team_hours__get from "./api/admin/registry/team-hours-GET.js";
import admin__registry__team_hours__delete from "./api/admin/registry/team-hours-DELETE.js";
import admin__registry__tooling__get from "./api/admin/registry/tooling-GET.js";
import admin__registry__tooling__delete from "./api/admin/registry/tooling-DELETE.js";
import admin__registry__training__get from "./api/admin/registry/training-GET.js";
import admin__registry__training__delete from "./api/admin/registry/training-DELETE.js";
import admin__registry__users__get from "./api/admin/registry/users-GET.js";
import admin__registry__users__delete from "./api/admin/registry/users-DELETE.js";

// ── Registry routes ────────────────────────────────────────────────────────────
app.get("/api/admin/registry/inventory", admin__registry__inventory__get);
app.delete("/api/admin/registry/inventory/:id", admin__registry__inventory__delete);
app.get("/api/admin/registry/task-planning", admin__registry__task_planning__get);
app.patch("/api/admin/registry/task-planning/:id", admin__registry__task_planning__patch);
app.delete("/api/admin/registry/task-planning/by-sn/:sn", admin__registry__task_planning__by_sn__delete);

// ── Product Structure (Planning module) ───────────────────────────────────────
app.get("/api/planning/product-structure",          planning__ps__get);
app.post("/api/planning/product-structure",         planning__ps__post);
app.delete("/api/planning/product-structure/:id",   planning__ps__delete);
app.post("/api/planning/product-structure/baseline",    planning__ps__baseline);
app.post("/api/planning/product-structure/rev-update",  planning__ps__rev_update);
app.get("/api/planning/ps-records",                 planning__ps_records__get);
app.delete("/api/admin/registry/task-planning/:id", admin__registry__task_planning__delete);
app.get("/api/admin/registry/tasks", admin__registry__tasks__get);
app.delete("/api/admin/registry/tasks/:id", admin__registry__tasks__delete);

// ── Bulk Import endpoints ─────────────────────────────────────────────────────
app.post("/api/admin/import/aircraft",          admin__import__aircraft__post);
app.post("/api/admin/import/tasks",             admin__import__tasks__post);
app.post("/api/admin/import/users",             admin__import__users__post);
app.post("/api/admin/import/inventory",         admin__import__inventory__post);
app.post("/api/admin/import/task-planning",                admin__import__task_planning__post);
app.get("/api/admin/task-planning/task-numbers",          admin__task_planning__task_numbers__get);
app.get("/api/admin/import/task-planning-template",       admin__import__task_planning_template__get);
app.post("/api/admin/client-intake/send",                 admin__client_intake__send__post);
app.post("/api/admin/import/team-hours",        admin__import__team_hours__post);
app.post("/api/admin/import/wo-rev",             admin__import__wo_rev__post);
app.get("/api/admin/import/wo-rev-template",     admin__import__wo_rev_template__get);
app.post("/api/admin/import/tooling-certs",     admin__import__tooling_certs__post);
app.post("/api/admin/import/employee-training", admin__import__employee_training__post);
app.post("/api/admin/employee-training/bulk",   admin__employee_training__bulk__post);
app.get("/api/admin/employee-training/next-id", admin__employee_training__next_id__get);
app.post("/api/admin/import/delivery-dates",    admin__import__delivery_dates__post);
app.post("/api/admin/import/workforce-baseline", admin__import__workforce_baseline__post);
app.post("/api/admin/import/safety-baseline",    admin__import__safety_baseline__post);
app.get("/api/admin/registry/team-hours", admin__registry__team_hours__get);
app.delete("/api/admin/registry/team-hours/:id", admin__registry__team_hours__delete);
app.get("/api/admin/registry/tooling", admin__registry__tooling__get);
app.delete("/api/admin/registry/tooling/:id", admin__registry__tooling__delete);
app.get("/api/admin/registry/training", admin__registry__training__get);
app.delete("/api/admin/registry/training/:id", admin__registry__training__delete);
app.get("/api/admin/registry/users", admin__registry__users__get);
app.delete("/api/admin/registry/users/:id", admin__registry__users__delete);
startDailyReportScheduler();
void startBqSyncScheduler();
startNightlyExportScheduler();
startDeliveryReadinessCron();

// Error middleware must be registered AFTER the routes it protects; Express
// only passes errors to middleware defined later in the stack.
app.use("/api", (err: unknown, req: Request, res: Response, _next: NextFunction) => {
	// Always respond JSON on /api so clients parsing response.json() don't
	// receive Express's default HTML error page for non-Error throws.
	console.error("ssr.api.error", {
		url: req.url,
		error: err instanceof Error ? err.stack : String(err),
	});
	res.status(500).json({ error: "Internal server error" });
});

function baseUrl(req: Request): string {
	return `${req.protocol}://${req.hostname}`;
}

function escapeXml(s: string): string {
	return s.replace(/[&<>"']/g, (c) =>
		// eslint-disable-next-line security/detect-object-injection
		({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!,
	);
}

app.get("/robots.txt", (req, res) => {
	if (isSystemHost(req)) {
		res
			.type("text/plain")
			.set("Cache-Control", "public, max-age=60, must-revalidate").set("Vary", "Host")
			.send("User-agent: *\nDisallow: /\n");
		return;
	}
	const base = baseUrl(req);
	const body = [
		"User-agent: *",
		"Allow: /",
		"",
		`Sitemap: ${base}/sitemap.xml`,
		"",
	].join("\n");
	res.type("text/plain").set("Cache-Control", "public, max-age=60, must-revalidate").set("Vary", "Host").send(body);
});

app.get("/sitemap.xml", (req, res) => {
	if (isSystemHost(req)) {
		const empty = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"/>\n`;
		res.type("application/xml").set("Cache-Control", "public, max-age=60, must-revalidate").set("Vary", "Host").send(empty);
		return;
	}
	const base = baseUrl(req);
	const urls = seoRoutes
		.filter((r) => typeof r.path === "string" && r.path.startsWith("/"))
		.map((r) => {
			const loc = `${base}${r.path}`;
			const parts = [`    <loc>${escapeXml(loc)}</loc>`];
			if (r.lastmod) parts.push(`    <lastmod>${escapeXml(r.lastmod)}</lastmod>`);
			if (r.changefreq) parts.push(`    <changefreq>${r.changefreq}</changefreq>`);
			if (r.priority !== undefined)
				parts.push(`    <priority>${r.priority.toFixed(1)}</priority>`);
			return `  <url>\n${parts.join("\n")}\n  </url>`;
		})
		.join("\n");
	const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
	res.type("application/xml").set("Cache-Control", "public, max-age=60, must-revalidate").set("Vary", "Host").send(body);
});

app.get("/llms.txt", llmsTxtHandler);

if (import.meta.env.PROD) {
	const __dirname = dirname(fileURLToPath(import.meta.url));
	const clientDir = join(__dirname, "client");
	const adSenseRuntimeConfig = loadAdSenseRuntimeConfig(__dirname);
	const indexNowKey = loadIndexNowKey(__dirname);

	registerAdSenseTextRoutes(app, adSenseRuntimeConfig);

	if (indexNowKey !== null) {
		app.get(`/${indexNowKey}.txt`, (_req, res) => {
			res.type("text/plain").set("Cache-Control", "public, max-age=86400").send(indexNowKey);
		});
	}

	app.use(
		express.static(clientDir, {
			index: false,
			setHeaders(res, filePath) {
				res.set(
					"Cache-Control",
					filePath.includes("/assets/")
						? "public, max-age=31536000, immutable"
						: "no-cache",
				);
			},
		}),
	);

	app.use((_req, res, next) => {
		res.set("Cache-Control", "no-cache");
		next();
	});

	let template: string;
	try {
		template = readFileSync(join(clientDir, "index.html"), "utf-8");
	} catch (err) {
		console.error("ssr.template.load-failed", {
			path: join(clientDir, "index.html"),
			error: err instanceof Error ? err.message : String(err),
		});
		process.exit(1);
	}
	if (!template.includes("<!--app-head-->") || !template.includes("<!--app-html-->")) {
		// Fail fast at boot, same as a template load failure above: without
		// markers, every .replace() call on the render path is a no-op and we
		// would serve a shell with no <head> content and no rendered body on
		// every request. Preferring process.exit over a degraded mode ensures
		// an operator notices and fixes the build rather than serving broken
		// SEO-invisible pages indefinitely.
		console.error("ssr.template.markers-missing", {
			hasHead: template.includes("<!--app-head-->"),
			hasHtml: template.includes("<!--app-html-->"),
		});
		process.exit(1);
	}
	const fallbackShell = template
		.replace("<!--app-head-->", "")
		.replace("<!--app-html-->", "");

	// Resolve the SSR module once into a stable render function. A failed
	// load is unrecoverable at runtime - exiting lets the container
	// scheduler restart with a clean slate rather than leaving the server
	// to serve silent 503s indefinitely against a single startup log.
	let renderFn: ((url: string, siteOrigin?: string) => Promise<SsrRenderResult>) | null = null;
	const SSR_MODULE_LOAD_TIMEOUT_MS = 30_000;
	const loadTimeout = setTimeout(() => {
		if (renderFn !== null) return;
		console.error("ssr.module.load-timeout", {
			timeoutMs: SSR_MODULE_LOAD_TIMEOUT_MS,
		});
		process.exit(1);
	}, SSR_MODULE_LOAD_TIMEOUT_MS);
	loadTimeout.unref();
	import("../entry-server").then(
		(mod) => {
			clearTimeout(loadTimeout);
			renderFn = mod.render;
		},
		(err) => {
			clearTimeout(loadTimeout);
			console.error("ssr.module.load-failed", {
				error: err instanceof Error ? err.stack : String(err),
			});
			process.exit(1);
		},
	);

	app.get(/.*/, async (req, res, next) => {
		if (req.method !== "GET") return next();
		if (req.path.startsWith("/api")) return next();
		if (extname(req.path)) return next();
		const sendFallback = () =>
			res
				.status(503)
				.set("Content-Type", "text/html; charset=utf-8")
				.set("Cache-Control", "no-store")
				.send(fallbackShell);
		if (renderFn === null) {
			// Module not yet resolved; fall back without logging to avoid startup
			// noise before the first render is even possible. A terminal load
			// failure (import reject or 30s timeout) process.exit(1)s from the
			// loader above, so this branch is only the brief warmup window.
			return sendFallback();
		}
		try {
			const result = await renderFn(
				req.url,
				`${req.protocol}://${req.hostname}`,
			);
			if (result.redirect) {
				// Redirect thrown from a loader/action surfaces as a Response.
				// Forward it so the browser actually navigates to the new URL
				// instead of seeing an empty shell with a stale status.
				res.redirect(result.status, result.redirect);
				return;
			}
			if (!result.html) {
				// A non-redirect Response was thrown from a loader (e.g.
				// `throw new Response(null, { status: 404 })`). renderToString
				// produced no markup, so we have a real status but no body.
				// Log so the case is observable in ops dashboards, and mark
				// no-store so CDNs don't cache an empty page as a valid hit.
				// User-visible 404 / error pages should come from a route
				// errorElement, not from this fallback path.
				console.error("ssr.render.error-response", {
					url: req.url,
					status: result.status,
				});
				res
					.status(result.status)
					.set("Content-Type", "text/html; charset=utf-8")
					.set("Cache-Control", "no-store")
					.send(fallbackShell);
				return;
			}
			// Per-host SEO injection. System URLs get a noindex meta so
			// crawlers drop them from the index over time; customer-attached
			// hosts get a self-canonical link so search engines treat them
			// as authoritative for the rendered content.
			const seoHead = isSystemHost(req)
				? `<meta name="robots" content="noindex,nofollow">`
				: `<link rel="canonical" href="${escapeXml(`${req.protocol}://${req.hostname}${req.path}`)}">`;
			// Function replacements disable String.replace's $-special sequences
			// ($&, $', $`, $$) so user-authored titles / JSON-LD like
			// "Save $& today" insert literally instead of being interpolated.
			const out = renderSsrDocument(
				template,
				{ ...result, head: seoHead + result.head },
				adSenseRuntimeConfig,
			);
			res
				.status(result.status)
				.set("Content-Type", "text/html; charset=utf-8")
				.set("Cache-Control", "no-cache")
				.send(out);
		} catch (err) {
			// 503 surfaces the failure in CDN/monitoring without caching a broken
			// page as success. console.error (not warn) puts it at the right log
			// level for the observability pipeline to alert on.
			console.error("ssr.render.failed", {
				url: req.url,
				// Log the full stack — React's renderToString annotates it with
				// the failing component's call tree, which the message alone
				// discards.
				error: err instanceof Error ? err.stack : String(err),
			});
			sendFallback();
		}
	});

	const shutdown = async (signal: string) => {
		console.log(`Got ${signal}, shutting down gracefully...`);
		// Scope the ERR_MODULE_NOT_FOUND suppression to the import() only.
		// A closeConnection() failure that happens to carry the same code
		// (unlikely but possible for wrapped errors) must not be silently
		// swallowed - it indicates a real db-close failure worth logging.
		let mod: { closeConnection?: () => Promise<void> | void } | null = null;
		try {
			const dbClient = "./db/index" + ".js";
			// Source-literal optional module path; no request, environment, or user input reaches import().
			// eslint-disable-next-line no-unsanitized/method
			mod = await import(/* @vite-ignore */ dbClient);
		} catch (error: unknown) {
			const code = (error as { code?: string } | null)?.code;
			if (code !== "ERR_MODULE_NOT_FOUND") {
				console.error("ssr.shutdown.db-import-failed", {
					error: error instanceof Error ? error.message : String(error),
				});
			}
		}
		if (mod && typeof mod.closeConnection === "function") {
			try {
				await mod.closeConnection();
				console.log("Database connections closed");
			} catch (error: unknown) {
				console.error("ssr.shutdown.db-close-failed", {
					error: error instanceof Error ? error.message : String(error),
				});
			}
		}
		process.exit(0);
	};

	(["SIGTERM", "SIGINT"] as const).forEach((signal) => {
		process.once(signal, () => {
			void shutdown(signal);
		});
	});

	const rawPort = process.env.PORT || "3000";
	const port = parseInt(rawPort, 10);
	if (!Number.isInteger(port) || port <= 0 || port > 65535) {
		// parseInt("abc") returns NaN; passing that to app.listen throws
		// synchronously before the server.on("error") handler below can catch
		// it. Fail fast with an actionable log rather than a cryptic crash.
		console.error("ssr.server.invalid-port", { rawPort });
		process.exit(1);
	}
	const host = process.env.HOST || "0.0.0.0";
	// Start listening IMMEDIATELY so Cloud Run health checks pass before
	// background migrations finish. All migrations run after the server is up.
	const server = app.listen(port, host, () => {
		console.log(`Server listening on http://${host}:${port}`);
	});
	server.on("error", (err: NodeJS.ErrnoException) => {
		console.error("ssr.server.listen-failed", {
			port,
			host,
			code: err.code,
			error: err.message,
		});
		process.exit(1);
	});
}

export default app;
